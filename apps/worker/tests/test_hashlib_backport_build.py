import hashlib
import importlib.util
import json
from pathlib import Path
import platform
import shutil
from unittest.mock import patch

import pytest

SOURCE = Path(__file__).resolve().parents[1] / 'security/cpython-hashlib'
spec = importlib.util.spec_from_file_location('hashlib_backport_build', SOURCE / 'build.py')
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)


@pytest.mark.parametrize('name', sorted(build.FILES))
def test_changed_upstream_source_cannot_reach_the_compiler(tmp_path, name):
    root = tmp_path / 'source'
    shutil.copytree(SOURCE, root)
    (root / name).write_bytes((root / name).read_bytes() + b'changed')
    with patch.object(build.subprocess, 'run') as compiler:
        with pytest.raises(RuntimeError, match='checksum mismatch'):
            build.build(root, tmp_path / 'output')
    compiler.assert_not_called()


def candidate(tmp_path):
    output = tmp_path / 'output'
    output.mkdir()
    for name in ['manifest.json', 'LICENSE']:
        shutil.copyfile(SOURCE / name, output / name)
    original = tmp_path / '_hashlib.so'
    original.write_bytes(b'original runtime module')
    binary = output / '_hashlib.so'
    binary.write_bytes(b'compiled upstream backport')
    receipt = {'schemaVersion': 1, 'source': build.identity(SOURCE),
               'python': [3, 14, 10], 'machine': platform.machine(),
               'originalModuleSha256': build.digest(original), 'moduleSha256': build.digest(binary)}
    (output / 'receipt.json').write_text(json.dumps(receipt))
    return output, original, receipt


@pytest.mark.parametrize('change', ['source', 'python', 'machine', 'original', 'binary', 'license'])
def test_stale_or_altered_build_cannot_replace_the_runtime_module(tmp_path, change):
    output, original, receipt = candidate(tmp_path)
    if change == 'source': receipt['source']['sourceCommit'] = '0' * 40
    elif change == 'python': receipt['python'] = [3, 14, 11]
    elif change == 'machine': receipt['machine'] = 'wrong-architecture'
    elif change == 'original': original.write_bytes(b'different base image module')
    elif change == 'binary': (output / '_hashlib.so').write_bytes(b'altered backport')
    elif change == 'license': (output / 'LICENSE').write_bytes(b'wrong license')
    (output / 'receipt.json').write_text(json.dumps(receipt))
    before = original.read_bytes()
    with patch.object(build, 'runtime', return_value=original), patch.object(build.sys, 'version_info', (3, 14, 10)):
        with pytest.raises(RuntimeError):
            build.install(output)
    assert original.read_bytes() == before


def test_validated_install_replaces_the_inode_and_keeps_the_receipt_and_license(tmp_path):
    output, original, receipt = candidate(tmp_path)
    inode = original.stat().st_ino
    with patch.object(build, 'runtime', return_value=original), patch.object(build.sys, 'version_info', (3, 14, 10)):
        build.install(output)
    assert hashlib.sha256(original.read_bytes()).hexdigest() == receipt['moduleSha256']
    assert original.stat().st_ino != inode
    assert not (output / '_hashlib.so').exists()
    assert json.loads((output / 'receipt.json').read_text()) == receipt
    assert (output / 'LICENSE').read_bytes() == (SOURCE / 'LICENSE').read_bytes()


def test_new_python_release_requires_retiring_the_backport():
    with patch.object(build.sys, 'version_info', (3, 14, 11)):
        with pytest.raises(RuntimeError, match='Retire this backport'):
            build.runtime()
