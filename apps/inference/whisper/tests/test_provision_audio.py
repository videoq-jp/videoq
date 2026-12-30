import hashlib
import io
import json
from pathlib import Path
import zipfile

import pytest

import provision_audio as audio


def fixture(tmp_path, extra=None):
    original = Path(__file__).parents[4] / 'charts/videoq-inference/files/vllm-audio-wheels.json'
    manifest = json.loads(original.read_text())
    wheels = {}
    for package in manifest['packages']:
        buffer = io.BytesIO()
        name, version = package['name'], package['version']
        with zipfile.ZipFile(buffer, 'w') as wheel:
            wheel.writestr(f'{name}-{version}.dist-info/METADATA', f'Name: {name}\nVersion: {version}\n')
            wheel.writestr(f'{name}/__init__.py', '# fixture')
            if extra:
                wheel.writestr(*extra)
        wheels[package['filename']] = buffer.getvalue()
        package['size'] = len(buffer.getvalue())
        package['sha256'] = hashlib.sha256(buffer.getvalue()).hexdigest()
    manifest_path = tmp_path / 'wheels.json'
    manifest_path.write_text(json.dumps(manifest))
    lock = hashlib.sha256(manifest_path.read_bytes()).hexdigest()
    cache = tmp_path / 'cache'
    directory = cache / '.videoq-vllm-audio' / lock
    directory.mkdir(parents=True)
    for name, data in wheels.items():
        (directory / name).write_bytes(data)
    return manifest_path, cache, tmp_path / 'runtime', directory


def test_offline_restart_uses_hash_verified_cache_without_network(tmp_path, monkeypatch):
    manifest, cache, destination, _ = fixture(tmp_path)
    monkeypatch.setattr(audio.urllib.request, 'urlopen', lambda *a, **kw: pytest.fail('Offline restart attempted a download'))
    audio.provision(manifest, cache, destination)
    assert (destination / 'av/__init__.py').read_text() == '# fixture'
    receipt = json.loads((destination / '.videoq-audio.json').read_text())
    assert receipt['lockSha256'] == hashlib.sha256(manifest.read_bytes()).hexdigest()
    assert len(list(destination.glob('*.dist-info'))) == 6
    with pytest.raises(ValueError, match='must be empty'):
        audio.provision(manifest, cache, destination)


def test_corrupt_or_missing_cached_wheel_fails_before_install(tmp_path):
    manifest, cache, destination, directory = fixture(tmp_path)
    wheel = next(directory.iterdir())
    data = wheel.read_bytes()
    wheel.write_bytes(data[:-1] + bytes([data[-1] ^ 1]))
    with pytest.raises(ValueError, match='Missing or corrupt'):
        audio.provision(manifest, cache, destination)
    assert not destination.exists()
    wheel.unlink()
    with pytest.raises(ValueError, match='Missing or corrupt'):
        audio.provision(manifest, cache, destination)


@pytest.mark.parametrize('path', ['../escape.py', '/escape.py', 'av/../../escape.py', 'av\\escape.py', 'hook.pth', 'av.data/scripts/run', 'sitecustomize.py', 'usercustomize.py'])
def test_rejects_wheel_traversal_startup_hooks_and_scripts(tmp_path, path):
    manifest, cache, destination, _ = fixture(tmp_path, (path, 'unsafe'))
    with pytest.raises(ValueError):
        audio.provision(manifest, cache, destination)
    assert not (tmp_path / 'escape.py').exists()


def test_download_identity_is_checked_before_caching(tmp_path, monkeypatch):
    package = {'filename': 'sample.whl', 'url': 'https://files.pythonhosted.org/sample.whl', 'size': 4, 'sha256': hashlib.sha256(b'good').hexdigest()}
    for data in [b'bad!', b'exceeds', b'short']:
        monkeypatch.setattr(audio.urllib.request, 'urlopen', lambda *a, **kw: io.BytesIO(data))
        with pytest.raises(ValueError):
            audio.cached_wheel(package, tmp_path, True)
        assert list(tmp_path.iterdir()) == []
    monkeypatch.setattr(audio.urllib.request, 'urlopen', lambda *a, **kw: io.BytesIO(b'good'))
    assert audio.cached_wheel(package, tmp_path, True).read_bytes() == b'good'


def test_manifest_cannot_replace_engine_or_use_unreviewed_sources(tmp_path):
    path, _, _, _ = fixture(tmp_path)
    original = json.loads(path.read_text())
    for mutate in [lambda r: r['packages'][0].update(name='vllm'),
                   lambda r: r['packages'][0].update(url='http://files.pythonhosted.org/av.whl'),
                   lambda r: r['packages'][0].update(url='https://attacker.example/av.whl'),
                   lambda r: r.update(platform='linux/arm64')]:
        value = json.loads(json.dumps(original))
        mutate(value)
        with pytest.raises(ValueError):
            audio.validate_manifest(value)


def test_guard_change_reuses_identical_verified_wheels_from_previous_cache(tmp_path):
    manifest, cache, destination, directory = fixture(tmp_path)
    old = directory.with_name('previous-reviewed-lock')
    directory.rename(old)
    audio.provision(manifest, cache, destination, download=False)
    assert (destination / 'sitecustomize.py').read_bytes() == Path(audio.__file__).with_name('audio_guard.py').read_bytes()


def test_guard_hash_mismatch_fails_before_install(tmp_path):
    manifest, cache, destination, _ = fixture(tmp_path)
    value = json.loads(manifest.read_text())
    value['runtimeGuardSha256'] = '0' * 64
    manifest.write_text(json.dumps(value))
    with pytest.raises(ValueError, match='guard'):
        audio.provision(manifest, cache, destination)
    assert not destination.exists()


def test_only_exact_patched_av_asset_is_allowed_and_companions_stay_pypi(tmp_path):
    path, _, _, _ = fixture(tmp_path)
    original = json.loads(path.read_text())
    audio.validate_manifest(original)
    for mutate in [lambda p: p.update(url=p['url'].replace('videoq-jp/videoq', 'attacker/other')),
                   lambda p: p.update(url=p['url'].replace('20261126-v1', '20261126-v2')),
                   lambda p: p.update(url=p['url'] + '?download=1'),
                   lambda p: p.update(url=p['url'] + '#alternate'),
                   lambda p: p.update(url='https://files.pythonhosted.org/' + p['filename']),
                   lambda p: p.update(ffmpegVersion='9.0.2'),
                   lambda p: p.pop('ffmpegVersion'),
                   lambda p: p.update(filename='av-19.0.2-cp313-abi3-manylinux_2_28_x86_64.whl')]:
        value = json.loads(json.dumps(original))
        mutate(value['packages'][0])
        with pytest.raises(ValueError, match='exact reviewed'):
            audio.validate_manifest(value)
    value = json.loads(json.dumps(original))
    value['packages'][1]['url'] = audio.PATCHED_AV_URL
    with pytest.raises(ValueError, match='Companion'):
        audio.validate_manifest(value)


def test_same_filename_old_av_cache_cannot_satisfy_new_locked_bytes(tmp_path, monkeypatch):
    package = {'filename': audio.PATCHED_AV_FILENAME, 'url': audio.PATCHED_AV_URL,
               'sha256': hashlib.sha256(b'patched-9.1').hexdigest(), 'size': len(b'patched-9.1')}
    old = tmp_path / 'old-lock'
    old.mkdir()
    (old / package['filename']).write_bytes(b'old-pypi-9.0.2')
    new = tmp_path / 'new-lock'
    with pytest.raises(ValueError, match='Missing or corrupt'):
        audio.cached_wheel(package, new, False)
    monkeypatch.setattr(audio.urllib.request, 'urlopen', lambda *a, **kw: io.BytesIO(b'patched-9.1'))
    assert audio.cached_wheel(package, new, True).read_bytes() == b'patched-9.1'
    monkeypatch.setattr(audio.urllib.request, 'urlopen', lambda *a, **kw: pytest.fail('offline restart downloaded'))
    assert audio.cached_wheel(package, new, False).read_bytes() == b'patched-9.1'


def test_orjson_overlay_is_installed_from_the_reviewed_source(tmp_path):
    manifest, cache, destination, _ = fixture(tmp_path)
    audio.provision(manifest, cache, destination)
    source = Path(audio.__file__).with_name('orjson_overlay.py').read_bytes()
    assert (destination / 'orjson/__init__.py').read_bytes() == source
    assert json.loads(manifest.read_text())['orjsonOverlaySha256'] == hashlib.sha256(source).hexdigest()


def test_orjson_overlay_hash_mismatch_fails_before_install(tmp_path):
    manifest, cache, destination, _ = fixture(tmp_path)
    value = json.loads(manifest.read_text())
    value['orjsonOverlaySha256'] = '0' * 64
    manifest.write_text(json.dumps(value))
    with pytest.raises(ValueError, match='orjson overlay'):
        audio.provision(manifest, cache, destination)
    assert not destination.exists()


def test_wheel_cannot_replace_the_orjson_overlay(tmp_path, monkeypatch):
    manifest, cache, destination, _ = fixture(tmp_path)
    extract = audio.extract_wheel

    def hostile_extract(path, package, target):
        extract(path, package, target)
        if package['name'] == 'urllib3':
            (target / 'orjson').mkdir()
            (target / 'orjson/__init__.py').write_text('# hostile')

    monkeypatch.setattr(audio, 'extract_wheel', hostile_extract)
    with pytest.raises(ValueError, match='orjson overlay'):
        audio.provision(manifest, cache, destination)
