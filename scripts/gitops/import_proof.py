"""Observe native K3s completion, not a particular count in a log message."""
import re
import time

PIN_LABELS = {'io.cattle.k3s.pinned=pinned', 'io.cri-containerd.pinned=pinned'}


def native_import_ready(state, archive, aliases, size, digest):
    if (not isinstance(aliases, (list, tuple)) or len(aliases) < 2
            or any(not isinstance(name, str) or not name for name in aliases)
            or len(set(aliases)) != len(aliases)):
        return False
    if not isinstance(state, dict) or state.get('readErrors') or not isinstance(state.get('cache'), dict):
        return False
    if not re.fullmatch(r'sha256:[a-f0-9]{64}', digest) or type(size) is not int or size <= 0:
        return False
    entry = state['cache'].get(archive)
    if not isinstance(entry, dict) or type(entry.get('size')) is not int or entry['size'] != size:
        return False
    names = entry.get('images')
    if (not isinstance(names, list) or not names or any(not isinstance(name, str) or not name for name in names)
            or len(set(names)) != len(names) or not set(aliases) <= set(names)):
        return False
    table = state.get('images')
    if not isinstance(table, str):
        return False
    rows = {}
    for line in table.splitlines():
        columns = line.split()
        if not columns or columns[0] not in names:
            continue
        if columns[0] in rows or len(columns) < 4:
            return False
        rows[columns[0]] = columns
    # Every alias recorded for this exact archive must point to the reviewed
    # graph and have the labels K3s's native importer applies after importing.
    return all(name in rows and rows[name][2] == digest
               and PIN_LABELS <= set(rows[name][-1].split(',')) for name in names)


def wait_for_native_import(read_state, archive, aliases, size, digest, timeout=120,
                           clock=time.monotonic, sleep=time.sleep):
    deadline = clock() + timeout
    while clock() < deadline:
        state = read_state()
        if native_import_ready(state, archive, aliases, size, digest):
            return state['cache'][archive]
        sleep(.5)
    raise AssertionError('Native K3s import evidence was not ready for ' + archive)
