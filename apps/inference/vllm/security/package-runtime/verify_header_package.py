"""Verify exact candidate header-package evidence; never authorize production adoption."""
import argparse
import base64
import hashlib
import json
from pathlib import Path, PurePosixPath
import re

from verify_kernel_sources import exported_uapi_path, verify as verify_sources


def verify_package_files(pin, sbom, files):
    matches = [p for p in sbom['artifacts'] if p['type'] == 'deb' and p['name'] == pin['package']]
    if len(matches) != 1:
        raise ValueError('Missing or ambiguous header package')
    package = matches[0]
    if package['version'] != pin['version'] or package['metadata']['architecture'] != pin['architecture']:
        raise ValueError('Wrong header package version/architecture')
    expected = {p['path']: p for p in pin['files']}
    listed = package['metadata']['files']
    if len(expected) != len(pin['files']) or len(listed) != len({p['path'] for p in listed}) or {p['path'] for p in listed} != set(expected):
        raise ValueError('Header package file inventory changed')
    md5s = {p['path']: p['digest'] for p in listed}
    headers = 0
    for path, known in expected.items():
        if '..' in PurePosixPath(path).parts:
            raise ValueError('Unsafe package path')
        if known['kind'] == 'header':
            if not path.startswith('/usr/include/') or not path.endswith('.h'):
                raise ValueError('Unexpected exported header path')
            headers += 1
        elif known['kind'] != 'documentation' or path not in (
                '/usr/share/doc/linux-libc-dev/copyright', '/usr/share/doc/linux-libc-dev/changelog.Debian.gz'):
            raise ValueError('Unexpected header-package payload')
        if known['mode'] & 0o7111:
            raise ValueError('Header package contains executable/special permissions')
        actual = files.get(path)
        if not actual or actual.get('type') != 'file' or any(actual.get(k) != known[k] for k in ('sha256', 'mode', 'uid', 'gid', 'size')):
            raise ValueError(f'Actual header/document bytes or metadata differ: {path}')
        if md5s[path] != {'algorithm': 'md5', 'value': known['md5']}:
            raise ValueError('Cataloged package checksum differs from authenticated Deb')
    if not headers:
        raise ValueError('Empty exported-header inventory')
    objects = [p for p, record in files.items() if (
        re.search(r'\.ko(?:\.(?:xz|gz|zst))?$', p) or PurePosixPath(p).name.startswith('vmlinuz'))]
    kernel_packages = [p['name'] for p in sbom['artifacts'] if re.match(
        r'^(?:linux-(?:image|modules|headers|kernel)(?:-|$)|kernel(?:-core|-modules)?$|linux$)', p['name'])]
    if objects or kernel_packages:
        raise ValueError('Kernel objects/packages invalidate the header-only scope')
    return {'packagePurl': package['purl'], 'headers': headers, 'documentation': len(expected) - headers,
            'knownKernelObjectsOrPackagesFound': False}


def primary_path_decisions(rows):
    decisions = []
    for row in rows:
        # Internal include/linux is distinct from exported include/uapi/linux.
        # Any affected UAPI path needs manual code/byte review, not this shortcut.
        if not row['programFiles'] or any(exported_uapi_path(p) is not None for p in row['programFiles']):
            raise ValueError('Affected exported UAPI source requires separate review')
        decisions.append({'id': row['id'], 'source': row['source'], 'sourceSha256': row['sha256'],
                          'affectedProgramFiles': row['programFiles'],
                          'candidatePackageFinding': 'vulnerable implementation not in this exported-header payload'})
    return decisions


def assess(inputs, review, package_pin_path, records, artifact):
    package_pin_path, artifact = Path(package_pin_path), Path(artifact)
    content = package_pin_path.read_bytes()
    if hashlib.sha256(content).hexdigest() != review['packageInventory']['sha256']:
        raise ValueError('Reviewed package-file pin checksum mismatch')
    pin = json.loads(content)
    target = next(p for p in inputs['osPackages'] if p['name'] == 'linux-libc-dev')
    if (pin['package'], pin['version'], pin['architecture'], pin['debSha256']) != (
            target['name'], target['version'], target['architecture'], target['sha256']):
        raise ValueError('Header-file pins differ from reviewed package inputs')
    read = lambda name: json.loads((artifact / name).read_text())
    sbom, raw, application = read('security.json.syft.json'), read('security.json.grype.json'), read('application.json')
    image = read('image.json')
    if len(image) != 1 or image[0]['Architecture'] != 'amd64':
        raise ValueError('Expected one native AMD64 image identity')
    config_bytes = base64.b64decode(sbom['source']['metadata']['config'])
    config = json.loads(config_bytes)
    if config.get('architecture') != 'amd64' or config.get('os') != 'linux' or image[0].get('Os') != 'linux':
        raise ValueError('Expected Linux AMD64 image configuration')
    identity = 'sha256:' + hashlib.sha256(config_bytes).hexdigest()
    if identity != image[0]['Id'] or identity != sbom['source']['metadata']['imageID']:
        raise ValueError('Candidate image/config/SBOM binding mismatch')
    if raw['source'] != {'type': sbom['source']['type'], 'target': sbom['source']['metadata']} or raw.get('ignoredMatches'):
        raise ValueError('Unsuppressed raw source binding required')
    if application['baseImage'] != inputs['baseImage'] or target not in application['osPackages']:
        raise ValueError('Application receipt differs from reviewed inputs')
    payload = (artifact / 'filesystem.json').read_bytes()
    expected_hash = application['filesystemInventory']['sha256']
    if hashlib.sha256(payload).hexdigest() != expected_hash:
        if not payload.endswith(b'\n') or hashlib.sha256(payload[:-1]).hexdigest() != expected_hash:
            raise ValueError('Actual filesystem inventory checksum mismatch')
        payload = payload[:-1]  # docker extraction's print adds one LF only.
    filesystem = json.loads(payload)
    facts = verify_package_files(pin, sbom, filesystem['after'])
    sources = verify_sources(review, records, raw)
    decisions = primary_path_decisions(review['rows'])
    return {'status': 'candidate-header-package-evidence-verified-not-production-clearance',
            'imageConfigDigest': identity, 'package': pin['package'], 'version': pin['version'],
            'packageInventorySha256': review['packageInventory']['sha256'],
            'filesystemInventorySha256': expected_hash, 'facts': facts,
            'primaryRecordsVerified': sources['records'], 'decisions': decisions,
            'productionPolicyApplied': False, 'registrySignatureVerified': False,
            'gpuCompatibilityVerified': False, 'hostKernelAssessed': False,
            'scope': 'Exact candidate exported-header package and listed primary CVEs only; immutable owned-image publication, canonical runtime and GPU acceptance remain required.'}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--artifact', required=True, type=Path)
    parser.add_argument('--records', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    here = Path(__file__).resolve().parent
    inputs = json.loads((here / 'inputs.json').read_text())
    review = json.loads((here / 'provenance/kernel-cna-review-inputs.json').read_text())
    result = assess(inputs, review, here / review['packageInventory']['path'], args.records, args.artifact)
    args.output.write_text(json.dumps(result, indent=2) + '\n')
    print(json.dumps({k: v for k, v in result.items() if k != 'decisions'}))
