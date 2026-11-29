"""Attach standard FDO package identity to pinned upstream static executables.

The source release version is 9.1; the actual six-commit build suffix and source
commit remain in the note and receipt. Allocated ELF sections must be unchanged.
This helper performs no download and executes no supplied executable.
"""
import argparse
import hashlib
import json
from pathlib import Path
import struct
import subprocess
import tarfile
import tempfile


def require(value, message):
    if not value:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def sections(data, machine):
    require(data[:7] == b'\x7fELF\x02\x01\x01', 'Expected little-endian ELF64')
    require(struct.unpack_from('<H', data, 18)[0] == machine, 'Wrong executable architecture')
    offset = struct.unpack_from('<Q', data, 40)[0]
    size, count, names_index = struct.unpack_from('<HHH', data, 58)
    require(size == 64 and 0 < names_index < count, 'Invalid ELF section table')
    require(offset + size * count <= len(data), 'Truncated ELF section table')
    table = [struct.unpack_from('<IIQQQQIIQQ', data, offset + size * i) for i in range(count)]
    strings = table[names_index]
    names = data[strings[4]:strings[4] + strings[5]]
    result = {}
    for entry in table:
        name = names[entry[0]:].split(b'\0', 1)[0].decode('ascii')
        require(name not in result, 'Duplicate ELF section')
        _, kind, flags, address, start, length, link, info, alignment, entsize = entry
        require(kind == 8 or start + length <= len(data), 'Truncated ELF section')
        content = b'' if kind == 8 else data[start:start + length]
        result[name] = {'kind': kind, 'flags': flags, 'address': address,
                        'length': length, 'alignment': alignment, 'sha256': digest(content),
                        'content': content}
    return result


def allocated(items):
    return {name: {key: value for key, value in section.items() if key != 'content'}
            for name, section in items.items() if section['flags'] & 2}


def package(archive, architecture, output):
    pins = json.loads(Path(__file__).with_name('pins.json').read_text())
    pin = pins['architectures'][architecture]
    archive = Path(archive)
    require(digest(archive.read_bytes()) == pin['archiveSha256'], 'Unreviewed FFmpeg archive')
    output = Path(output)
    require(not output.exists(), 'Output must be a fresh directory')
    prefix = f"ffmpeg-{pins['buildVersion']}-{pin['platform']}-lgpl-9.1"
    metadata = {'type': 'generic', 'name': 'ffmpeg', 'version': pins['version'],
                'vendor': 'FFmpeg', 'license': pins['license'],
                'sourceRepo': 'https://git.ffmpeg.org/ffmpeg.git', 'commit': pins['sourceCommit'],
                'buildVersion': pins['buildVersion'], 'upstreamRelease': pins['upstreamRelease']}
    payload = json.dumps(metadata, separators=(',', ':')).encode() + b'\0'
    payload += b'\0' * (-len(payload) % 4)
    note = struct.pack('<III', 4, len(payload), 0xcafe1a7e) + b'FDO\0' + payload
    receipts = {}
    with tempfile.TemporaryDirectory(prefix='videoq-ffmpeg-package-') as temp:
        temp = Path(temp)
        (temp / 'note').write_bytes(note)
        with tarfile.open(archive, 'r:xz') as source:
            for name in ['ffmpeg', 'ffprobe']:
                member = source.getmember(prefix + '/bin/' + name)
                require(member.isfile(), 'Executable must be a regular file')
                original = source.extractfile(member).read()
                require(digest(original) == pin[name + 'Sha256'], 'Unreviewed ' + name + ' executable')
                before = sections(original, pin['machine'])
                require('.note.package' not in before, 'Unexpected existing package note')
                path = temp / name
                path.write_bytes(original)
                subprocess.run(['objcopy', '--add-section', '.note.package=' + str(temp / 'note'),
                                '--set-section-flags', '.note.package=readonly', str(path)], check=True)
                modified = path.read_bytes()
                after = sections(modified, pin['machine'])
                require(allocated(before) == allocated(after), 'Allocated ELF content changed')
                require(set(after) == set(before) | {'.note.package'}, 'Unexpected section changes')
                require(after['.note.package']['content'] == note, 'Package note differs')
                for section_name in before:
                    if section_name == '.shstrtab':
                        # The added section name extends only the section-name table.
                        old, new = before[section_name], after[section_name]
                        require(old['kind'] == 3 and old['flags'] == 0,
                                'Unexpected section-name string table')
                        require(new['content'] == old['content'] + b'.note.package\0',
                                'Unexpected section-name table modification')
                        for key in ['kind', 'flags', 'address', 'alignment']:
                            require(old[key] == new[key], 'Section-name table attributes changed')
                    else:
                        require(before[section_name] == after[section_name],
                                'Original ELF section changed: ' + section_name)
                path.chmod(0o755)
                receipts[name] = {'upstreamSha256': digest(original), 'packagedSha256': digest(modified),
                                  'allocatedSectionsUnchanged': True}
            license_member = source.getmember(prefix + '/LICENSE.txt')
            require(license_member.isfile(), 'License must be a regular file')
            license_data = source.extractfile(license_member).read()
            require(b'GNU LESSER GENERAL PUBLIC LICENSE' in license_data, 'Missing LGPL notice')
        output.mkdir(parents=True)
        for name in receipts:
            (output / name).write_bytes((temp / name).read_bytes())
            (output / name).chmod(0o755)
        (output / 'LICENSE.txt').write_bytes(license_data)
        receipt = {'architecture': architecture, 'archiveSha256': pin['archiveSha256'],
                   'package': metadata, 'binaries': receipts}
        (output / 'source.json').write_text(json.dumps(receipt, indent=2) + '\n')
        return receipt


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive', required=True)
    parser.add_argument('--architecture', required=True, choices=['arm64', 'amd64'])
    parser.add_argument('--output', required=True)
    args = parser.parse_args()
    print(json.dumps(package(args.archive, args.architecture, args.output), indent=2))
