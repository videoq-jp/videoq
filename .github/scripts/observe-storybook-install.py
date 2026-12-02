"""Private npm diagnostics. Only fixed phase names and numeric measurements leave temp."""
import json
import math
import os
from pathlib import Path
import re
import resource
import signal
import subprocess
import sys
import time

COMMAND = ['npm', 'ci', '--ignore-scripts', '--workspace', '@videoq/web',
           '--workspace', '@videoq/api', '--include-workspace-root']
PHASES = ('npm:load', 'idealTree', 'reify', 'reify:loadTrees', 'reify:unpack',
          'auditReport:getReport', 'auditReport:init', 'command:ci', 'npm')
LIMIT = 8 * 1024 * 1024


def number(value):
    return type(value) in (int, float) and math.isfinite(value) and 0 <= value <= 1e9


def write_state(directory, elapsed, cpu=None, exit_code=None):
    state = {'elapsed_ms': round(elapsed * 1000, 3), 'cpu_ms': cpu,
             'exit_code': exit_code, 'complete': exit_code is not None}
    temp = directory / 'state.tmp'
    temp.write_text(json.dumps(state))
    temp.replace(directory / 'state.json')


def run(directory, command=COMMAND):
    # Refuse reuse, including symlinks; no old timing may be mistaken for this run.
    directory.mkdir(mode=0o700)
    logs = directory / 'logs'
    logs.mkdir(mode=0o700)
    env = dict(os.environ, NPM_CONFIG_TIMING='true', NPM_CONFIG_LOGS_DIR=str(logs))
    start = time.monotonic()
    before = resource.getrusage(resource.RUSAGE_CHILDREN)
    write_state(directory, 0)
    with (directory / 'private-output').open('xb') as output:
        os.chmod(directory / 'private-output', 0o600)
        child = subprocess.Popen(command, env=env, stdout=output, stderr=output)
        previous = {}

        def forward(signum, _frame):
            child.send_signal(signum)

        try:
            for sig in (signal.SIGINT, signal.SIGTERM):
                previous[sig] = signal.signal(sig, forward)
            while child.poll() is None:
                write_state(directory, time.monotonic() - start)
                time.sleep(1)
            after = resource.getrusage(resource.RUSAGE_CHILDREN)
            cpu = ((after.ru_utime + after.ru_stime) - (before.ru_utime + before.ru_stime)) * 1000
            code = child.returncode if child.returncode >= 0 else 128 - child.returncode
            write_state(directory, time.monotonic() - start, round(cpu, 3), code)
            return code
        finally:
            for sig, handler in previous.items():
                signal.signal(sig, handler)


def read_json(path):
    if path.is_symlink() or not path.is_file() or path.stat().st_size > LIMIT:
        raise ValueError('unavailable')
    return json.loads(path.read_text())


def summary(directory):
    result = {'complete': False, 'exit_code': None, 'elapsed_ms': None,
              'cpu_ms': None, 'phases_ms': {}}
    try:
        state = read_json(directory / 'state.json')
        if number(state.get('elapsed_ms')):
            result['elapsed_ms'] = state['elapsed_ms']
        if number(state.get('cpu_ms')):
            result['cpu_ms'] = state['cpu_ms']
        code = state.get('exit_code')
        if state.get('complete') is True and type(code) is int and 0 <= code <= 255:
            result.update(complete=True, exit_code=code)
    except (OSError, ValueError, TypeError):
        pass
    # Never echo parse errors, keys, filenames, URLs, npm output or environment.
    logs = directory / 'logs'
    if directory.is_symlink() or logs.is_symlink():
        return result
    for path in sorted(logs.glob('*-timing.json'))[:8]:
        try:
            timers = read_json(path).get('timers', {})
            for phase in PHASES:
                value = timers.get(phase)
                if number(value):
                    result['phases_ms'][phase] = value
        except (OSError, ValueError, TypeError, AttributeError):
            pass
    # npm debug logs retain completed timers even if the final timing JSON is absent.
    pattern = re.compile(r'^\d+ timing (' + '|'.join(re.escape(p) for p in PHASES) + r') Completed in (\d+)ms$')
    for path in sorted(logs.glob('*-debug-*.log'))[:8]:
        try:
            if path.is_symlink() or path.stat().st_size > LIMIT:
                continue
            for line in path.read_text().splitlines():
                match = pattern.fullmatch(line)
                if match and number(int(match[2])):
                    result['phases_ms'][match[1]] = int(match[2])
        except (OSError, UnicodeError):
            pass
    return result


if __name__ == '__main__':
    try:
        mode, location = sys.argv[1:]
        directory = Path(location)
        if mode == 'run':
            sys.exit(run(directory))
        if mode != 'summary':
            raise ValueError('mode')
        print(json.dumps(summary(directory), sort_keys=True))
    except Exception:
        print('Install observation unavailable', file=sys.stderr)
        sys.exit(1)
