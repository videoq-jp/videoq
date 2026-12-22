"""Preserve one source-reviewed, unexpired CD archive; never fetch public assets."""
import datetime
import hashlib
import json
from pathlib import Path, PurePosixPath
import stat
import subprocess
import sys
import zipfile

SOURCE = 'f3d6bff612c9cd80da6315fe23c13f39ea401993'
RUN = 46749333524
ARTIFACT = 15540034918
REPOSITORY = 1083911938
DIGEST = '01f14c78a922b24b9f2388c7efab9afbffa34a83a90a124e1b70bf03187a6c5a'


def validate_metadata(artifact, run, now):
    if not __debug__:
        raise RuntimeError('Optimized validation is forbidden')
    assert artifact['id'] == ARTIFACT
    assert artifact['name'] == 'application-' + SOURCE
    assert artifact['digest'] == 'sha256:' + DIGEST
    assert artifact['expired'] is False
    assert datetime.datetime.fromisoformat(artifact['expires_at'].replace('Z', '+00:00')) > now
    origin = artifact['workflow_run']
    assert (origin['id'], origin['repository_id'], origin['head_repository_id']) == (RUN, REPOSITORY, REPOSITORY)
    assert origin['head_sha'] == SOURCE and origin['head_branch'] == 'main'
    assert run['id'] == RUN and run['repository']['id'] == REPOSITORY
    assert run['head_repository']['id'] == REPOSITORY
    assert run['head_sha'] == SOURCE and run['head_branch'] == 'main'
    assert run['path'] == '.github/workflows/cd.yml' and run['event'] == 'workflow_run'
    assert run['run_attempt'] == 1 and run['status'] == 'completed' and run['conclusion'] == 'success'


def validate_archive(path, artifact):
    assert path.stat().st_size == artifact['size_in_bytes']
    assert hashlib.sha256(path.read_bytes()).hexdigest() == DIGEST
    with zipfile.ZipFile(path) as archive:
        entries = archive.infolist()
        assert len(entries) == len({e.filename for e in entries})
        for entry in entries:
            name = PurePosixPath(entry.filename)
            assert not name.is_absolute() and '..' not in name.parts and '\\' not in entry.filename
            assert not stat.S_ISLNK(entry.external_attr >> 16)
        assert any(e.filename.startswith('web/assets/assets/') for e in entries)
        assert archive.testzip() is None


def main(output):
    directory = Path(output)
    directory.mkdir(mode=0o700)  # Existing output is refused.
    api = lambda endpoint: subprocess.check_output(['gh', 'api', 'repos/videoq-jp/videoq/' + endpoint])
    artifact = json.loads(api('actions/artifacts/' + str(ARTIFACT)))
    run = json.loads(api('actions/runs/' + str(RUN)))
    now = datetime.datetime.now(datetime.timezone.utc)
    validate_metadata(artifact, run, now)
    path = directory / 'f3-application.zip'
    with path.open('xb') as stream:
        subprocess.run(['gh', 'api', 'repos/videoq-jp/videoq/actions/artifacts/' + str(ARTIFACT) + '/zip'], stdout=stream, check=True)
    validate_archive(path, artifact)
    receipt = {'schema': 1, 'kind': 'verified-original-cd-custody', 'source': SOURCE,
               'originalArtifact': artifact, 'originalRun': run,
               'originalArchiveSHA256': DIGEST, 'verifiedAt': now.isoformat(),
               'limit': 'A new custody artifact has its own identity and expiry. Original expiry is unchanged; adoption requires exact new ID/digest and independent lineage review.'}
    (directory / 'custody-source.json').write_text(json.dumps(receipt, indent=2) + '\n')
    print(json.dumps({'source': SOURCE, 'originalArtifact': ARTIFACT, 'sha256': DIGEST, 'originalExpiresAt': artifact['expires_at']}))


if __name__ == '__main__':
    main(sys.argv[1])
