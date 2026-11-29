"""Fetch pinned candidate payloads for subsequent offline installation.

Hashes are trust anchors from reviewed inputs.json; this does not replace the
independent archive-signature/index verification documented in README.md.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import tempfile
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent


def payloads(inputs):
    result = []
    snapshot = inputs['ubuntuSnapshot']['url']
    if not re.fullmatch(r'https://snapshot\.ubuntu\.com/ubuntu/[0-9]{8}T[0-9]{6}Z/', snapshot):
        raise ValueError('Invalid snapshot origin')
    packages = inputs['osPackages']
    if len({p['name'] for p in packages}) != len(packages):
        raise ValueError('Duplicate package')
    for pin in packages + [inputs['pythonPatch']]:
        url = urlsplit(pin['url'])
        name = url.path.rsplit('/', 1)[-1]
        is_wheel = pin is inputs['pythonPatch']
        if (url.scheme != 'https' or url.query or url.fragment or url.username
                or url.password or url.port or not name
                or not re.fullmatch(r'[A-Za-z0-9_.+%~-]+', name)
                or not re.fullmatch(r'[0-9a-f]{64}', pin['sha256'])
                or type(pin['size']) is not int or not 0 < pin['size'] <= 64 * 1024 * 1024):
            raise ValueError('Invalid payload pin')
        if is_wheel:
            if url.netloc != 'files.pythonhosted.org' or name != pin['filename'] or not name.endswith('.whl'):
                raise ValueError('Invalid wheel origin or filename')
        elif not pin['url'].startswith(snapshot + 'pool/') or not name.endswith('.deb'):
            raise ValueError('Invalid Debian snapshot payload')
        result.append((name, pin))
    if len({name for name, _ in result}) != len(result):
        raise ValueError('Duplicate filename')
    return result


def verify(path, pin):
    if path.is_symlink() or not path.is_file() or path.stat().st_size != pin['size']:
        raise ValueError(f'Payload size/type mismatch: {path.name}')
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(chunk)
    if digest.hexdigest() != pin['sha256']:
        raise ValueError(f'Payload checksum mismatch: {path.name}')


def fetch(inputs, output, opener=urlopen):
    pins = payloads(inputs)
    output = Path(output)
    if output.exists() or output.is_symlink():
        raise ValueError('Output must not exist')
    # Nothing is published until every payload is complete and verified.
    with tempfile.TemporaryDirectory(dir=output.parent, prefix='.vllm-payloads-') as temporary:
        staged = Path(temporary) / 'payloads'
        staged.mkdir()
        for name, pin in pins:
            path = staged / name
            request = Request(pin['url'], headers={'User-Agent': 'VideoQ-candidate-build'})
            with opener(request, timeout=120) as response, path.open('xb') as stream:
                if urlsplit(response.geturl()).scheme != 'https':
                    raise ValueError('Insecure payload redirect')
                size = 0
                while chunk := response.read(1024 * 1024):
                    size += len(chunk)
                    if size > pin['size']:
                        raise ValueError(f'Payload exceeds pinned size: {name}')
                    stream.write(chunk)
            verify(path, pin)
        # The output path is exclusively owned by this invocation.
        if output.exists() or output.is_symlink():
            raise ValueError('Output appeared during fetch')
        staged.rename(output)
    return {'verifiedPayloads': len(pins), 'inputsSha256': hashlib.sha256(
        json.dumps(inputs, sort_keys=True, separators=(',', ':')).encode()).hexdigest()}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--verify-only', action='store_true')
    args = parser.parse_args()
    inputs = json.loads((HERE / 'inputs.json').read_text())
    if args.verify_only:
        for name, pin in payloads(inputs):
            verify(args.output / name, pin)
        print(json.dumps({'verifiedPayloads': len(payloads(inputs))}))
    else:
        print(json.dumps(fetch(inputs, args.output)))
