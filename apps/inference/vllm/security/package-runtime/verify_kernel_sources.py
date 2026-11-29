"""Verify primary CNA review inputs, without issuing runtime applicability clearance."""
import argparse
import concurrent.futures
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import tempfile
from urllib.request import HTTPRedirectHandler, Request, build_opener

LINUX_CNA = '416baaa9-dc9f-4396-8d5f-8c081fb06d67'
CURRENT_REVISION_URL = 'https://api.github.com/repos/CVEProject/cvelistV5/commits/main'


class NoSourceRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, response, code, message, headers, new_url):
        # Never forward the revision API credential or change a reviewed URL.
        return None


def exported_uapi_path(value):
    path = PurePosixPath(value)
    if path.is_absolute() or '..' in path.parts or '\\' in value:
        raise ValueError('Unsafe Linux source path')
    if value.startswith('include/uapi/'):
        return '/usr/include/' + value.removeprefix('include/uapi/')
    if value.startswith('arch/x86/include/uapi/'):
        return '/usr/include/x86_64-linux-gnu/' + value.removeprefix('arch/x86/include/uapi/')
    if 'uapi' in path.parts:
        raise ValueError('Unreviewed architecture or UAPI mapping')
    # include/linux is kernel-internal, even when /usr/include/linux has the
    # same basename. Never collapse it into the exported header namespace.
    return None


def source_url(identifier, revision):
    if not re.fullmatch(r'CVE-[0-9]{4}-[0-9]{4,}', identifier) or not re.fullmatch(r'[0-9a-f]{40}', revision):
        raise ValueError('Invalid primary-source identity')
    year, number = identifier.split('-')[1:]
    return f'https://raw.githubusercontent.com/CVEProject/cvelistV5/{revision}/cves/{year}/{number[:-3]}xxx/{identifier}.json'


def fetch_sources(inputs, records, opener=None, github_token=None):
    records = Path(records)
    if records.exists() or records.is_symlink():
        raise ValueError('Fresh primary-record output directory required')
    if opener is None:
        opener = build_opener(NoSourceRedirect()).open
    def read(url):
        headers = {'User-Agent': 'VideoQ-primary-source-verifier', 'Cache-Control': 'no-cache'}
        if url == CURRENT_REVISION_URL and github_token:
            headers['Authorization'] = 'Bearer ' + github_token
        request = Request(url, headers=headers)
        with opener(request, timeout=40) as response:
            data = response.read(2 * 1024 * 1024 + 1)
        if len(data) > 2 * 1024 * 1024:
            raise ValueError('Primary-source response exceeds limit')
        return data
    # Freeze the current public head first: reproduce the exact read and catch
    # changes to existing CVE records, not just new IDs in the scanner database.
    revision = json.loads(read(CURRENT_REVISION_URL))['sha']
    if not re.fullmatch(r'[0-9a-f]{40}', revision):
        raise ValueError('Invalid current CVE-list revision')
    rows = inputs['rows']
    if len(rows) != len({r['id'] for r in rows}):
        raise ValueError('Duplicate primary record')
    with tempfile.TemporaryDirectory(dir=records.parent, prefix='.cna-source-fetch-') as temporary:
        staged = Path(temporary) / 'records'
        staged.mkdir()
        def one(row):
            if row['source'] != source_url(row['id'], inputs['cveListRevision']):
                raise ValueError('Unreviewed primary-source URL')
            url = source_url(row['id'], revision)
            data = read(url)
            # A changed current record fails against the reviewed digest even
            # when its CVE ID and programFiles appear superficially unchanged.
            verify_record(row, data, inputs['cveListRevision'])
            (staged / (row['id'] + '.json')).write_bytes(data)
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            list(pool.map(one, rows))
        metadata = {'currentCveListRevision': revision, 'reviewedCveListRevision': inputs['cveListRevision'],
                    'retrievedAt': datetime.now(timezone.utc).isoformat(), 'records': len(rows),
                    'allCurrentRecordsMatchReviewedHashes': True}
        (staged / 'fetch.json').write_text(json.dumps(metadata, indent=2) + '\n')
        if records.exists() or records.is_symlink():
            raise ValueError('Primary-record output appeared during fetch')
        staged.rename(records)
    return metadata


def verify_record(row, data, revision):
    identifier = row['id']
    expected_url = source_url(identifier, revision)
    if row['source'] != expected_url or hashlib.sha256(data).hexdigest() != row['sha256']:
        raise ValueError('Primary-source URL or checksum mismatch')
    record = json.loads(data)
    metadata = record['cveMetadata']
    cna = record['containers']['cna']
    if metadata['cveId'] != identifier or metadata['state'] != 'PUBLISHED' or cna['providerMetadata']['orgId'] != LINUX_CNA:
        raise ValueError('Primary record identity/provider/state mismatch')
    affected = cna['affected']
    if not affected or any(item.get('product') != 'Linux' or item.get('vendor') != 'Linux' for item in affected):
        raise ValueError('Unexpected affected product')
    files = sorted({value for item in affected for value in item.get('programFiles', [])})
    if not files or files != row['programFiles']:
        raise ValueError('Missing or changed affected program files')
    exported = sorted({mapped for value in files if (mapped := exported_uapi_path(value)) is not None})
    if sorted(row['possibleExportedUapiPaths']) != exported:
        raise ValueError('Recorded UAPI mapping differs from primary source')
    return {'id': identifier, 'programFiles': files, 'possibleExportedUapiPaths': exported}


def verify(inputs, records, raw):
    # The scanned priority set, rather than the evidence's declared count, is
    # authoritative. Missing/new CVEs cannot disappear from this source check.
    matches = [m for m in raw['matches'] if m['vulnerability']['severity'].lower() in ('high', 'critical', 'unknown')]
    if not matches or any(m['artifact']['name'] != inputs['package'] or m['artifact']['version'] != inputs['version'] for m in matches):
        raise ValueError('Priority findings differ from the reviewed header package')
    identifiers = {m['vulnerability']['id'] for m in matches}
    rows = inputs['rows']
    if len(rows) != len({r['id'] for r in rows}) or {r['id'] for r in rows} != identifiers:
        raise ValueError('Missing, duplicate or unreviewed priority CVE')
    result = []
    for row in rows:
        path = Path(records) / (row['id'] + '.json')
        if path.is_symlink() or not path.is_file():
            raise ValueError('Missing or symlinked primary record')
        result.append(verify_record(row, path.read_bytes(), inputs['cveListRevision']))
    return {'status': 'primary-sources-verified-not-runtime-clearance',
            'records': len(result), 'rowsWithExportedUapi': [r for r in result if r['possibleExportedUapiPaths']],
            'runtimeApplicabilityAssessed': False, 'hostKernelAssessed': False,
            'gpuImpactAssessed': False}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--inputs', required=True, type=Path)
    parser.add_argument('--records', required=True, type=Path)
    parser.add_argument('--raw-scan', required=True, type=Path)
    parser.add_argument('--download', action='store_true', help='Fetch the current public revision and reject any changed reviewed record')
    args = parser.parse_args()
    inputs = json.loads(args.inputs.read_text())
    freshness = fetch_sources(inputs, args.records, github_token=os.environ.get('GH_TOKEN')) if args.download else None
    result = verify(inputs, args.records, json.loads(args.raw_scan.read_text()))
    result['currentSourceFetch'] = freshness
    print(json.dumps(result))
