"""Exercise the pinned llama.cpp image with the chart's real local CPU models."""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import re
import subprocess
import time
import urllib.request
import uuid

ROOT = Path(__file__).resolve().parents[3]
POLICY = ROOT / 'apps/inference/llamacpp/security/runtime-pins.json'
PROVENANCE = ROOT / 'apps/inference/llamacpp/provenance.json'
# The minimal runtime has no shell or HTTP client. A pinned probe joins only the
# server's own network namespace (which has no external network).
PROBE_IMAGE = 'python:3.12.16-slim-trixie@sha256:5e2bdb1b0d542d5039cffb8181c65930093949194a65c365dfb1b0fe13a4fa5b'
PROBE = r'''import json,sys,time,urllib.error,urllib.request
mode,target=sys.argv[1],sys.argv[2]
if mode=='health':
 deadline=time.monotonic()+float(sys.argv[3])
 while True:
  try:
   with urllib.request.urlopen('http://127.0.0.1:8000/health',timeout=3) as r:
    sys.stdout.write(r.read().decode());break
  except (OSError,ValueError):
   if time.monotonic()>=deadline:sys.exit(3)
   time.sleep(2)
else:
 request=urllib.request.Request('http://127.0.0.1:8000'+target,data=sys.stdin.buffer.read(),headers={'Content-Type':'application/json'})
 try:
  with urllib.request.urlopen(request,timeout=180) as r:sys.stdout.write(r.read().decode())
 except urllib.error.HTTPError as e:
  sys.stderr.write(e.read().decode());sys.exit(22)
'''


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def command(*args, timeout=240, **kwargs):
    return subprocess.run(args, check=True, capture_output=True, text=True, timeout=timeout, **kwargs).stdout


def native_architecture(value):
    normalized = {'x86_64': 'amd64', 'amd64': 'amd64', 'aarch64': 'arm64', 'arm64': 'arm64'}.get(value.strip())
    require(normalized is not None, 'Unsupported native Docker architecture')
    return normalized


def model_identity(model):
    return {name: model[key] for name, key in [('repo', 'modelRepo'), ('revision', 'modelRevision'),
                                              ('file', 'modelFile'), ('sha256', 'modelSha256')]}


def file_sha256(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def verified_model(model, cache):
    identity = model_identity(model)
    require(re.fullmatch(r'[\w.-]+/[\w.-]+', identity['repo']) is not None
            and re.fullmatch(r'[a-f0-9]{40}', identity['revision']) is not None
            and Path(identity['file']).name == identity['file'] and identity['file'].endswith('.gguf')
            and re.fullmatch(r'[a-f0-9]{64}', identity['sha256']) is not None, 'Invalid pinned model identity')
    directory = cache / identity['revision']
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / identity['file']
    if not path.exists():
        temporary = directory / (identity['file'] + '.' + uuid.uuid4().hex + '.part')
        try:
            url = f"https://huggingface.co/{identity['repo']}/resolve/{identity['revision']}/{identity['file']}"
            with urllib.request.urlopen(url, timeout=120) as response, temporary.open('xb') as output:
                while chunk := response.read(1024 * 1024):
                    output.write(chunk)
            require(file_sha256(temporary) == identity['sha256'], 'Downloaded model checksum mismatch')
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)
    require(file_sha256(path) == identity['sha256'], 'Cached model checksum mismatch')
    return identity


def check_chat(response, stream):
    answer = response['choices'][0]['message']['content']
    require(isinstance(answer, str) and '確認完了' in answer, 'Native chat response differs')
    require('data: [DONE]' in stream.splitlines(), 'Missing SSE terminal marker')
    chunks = [json.loads(line.removeprefix('data: ')) for line in stream.splitlines()
              if line.startswith('data: ') and line != 'data: [DONE]']
    combined = ''.join(chunk['choices'][0].get('delta', {}).get('content') or ''
                       for chunk in chunks if chunk.get('choices'))
    require('確認完了' in combined, 'Native streamed answer differs')
    return {'answer': answer, 'streamedAnswer': combined, 'streamDone': True}


def check_embedding(response):
    vectors = [row['embedding'] for row in response['data']]
    require(len(vectors) == 2 and all(len(vector) == 1536 and all(math.isfinite(x) for x in vector)
            and sum(x*x for x in vector) > 0 for vector in vectors), 'Native embedding contract differs')
    require(vectors[0] != vectors[1], 'Different inputs produced identical embedding vectors')
    return {'count': 2, 'dimensions': [1536, 1536], 'finiteNonzero': True, 'vectorsDiffer': True}


def render_inputs():
    script = r"""
const fs=require('node:fs'),{execFileSync}=require('node:child_process'),yaml=require('yaml');
const values=yaml.parse(fs.readFileSync('charts/videoq-inference/values.yaml','utf8'));
const docs=yaml.parseAllDocuments(execFileSync(process.env.HELM_BIN||'helm',
 ['template','native-cpu','charts/videoq-inference'],{encoding:'utf8'})).map(d=>{if(d.errors.length)throw d.errors[0];return d.toJSON()});
const servers=docs.filter(d=>d?.kind==='Deployment').flatMap(d=>d.spec.template.spec.containers
 .filter(c=>['chat','embedding'].includes(c.name)));
process.stdout.write(JSON.stringify({models:values.servers,servers}));
"""
    return json.loads(command('node', '-e', script, cwd=ROOT))


def exercise(image, architecture, server, model, cache, directory):
    role = server['name']
    identity = verified_model(model, cache)
    require(server['args'][0:2] == ['--model', '/models/' + identity['revision'] + '/' + identity['file']],
            'Rendered model path differs from pinned model')
    name = 'videoq-llamacpp-native-' + role + '-' + uuid.uuid4().hex[:16]
    created = False
    try:
        command('docker', 'create', '--platform', 'linux/' + architecture, '--name', name, '--network', 'none', '--user', '10001:10001',
                '--read-only', '--cpus', '2', '--memory', '5g' if role == 'chat' else '3g',
                '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
                '--tmpfs', '/tmp:rw,noexec,nosuid,size=256m,uid=10001,gid=10001',
                '-e', 'HF_HUB_OFFLINE=1', '-v', str(cache) + ':/models:ro', image, *server['args'])
        created = True
        command('docker', 'start', name)
        inspected = json.loads(command('docker', 'inspect', name))[0]
        confinement = {'user': inspected['Config']['User'], 'networkMode': inspected['HostConfig']['NetworkMode'],
                       'readOnlyRootfs': inspected['HostConfig']['ReadonlyRootfs'], 'capDrop': inspected['HostConfig']['CapDrop']}
        require(confinement == {'user': '10001:10001', 'networkMode': 'none', 'readOnlyRootfs': True, 'capDrop': ['ALL']},
                'Serving confinement differs')
        started = time.monotonic()
        probe = server['startupProbe']
        budget = probe['periodSeconds'] * probe['failureThreshold']

        def probe_run(*probe_args, payload=None, timeout=240):
            return command('docker', 'run', '--rm', '-i', '--network', 'container:' + name, '--read-only',
                           '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--user', '10001:10001',
                           '--entrypoint', '/usr/local/bin/python', PROBE_IMAGE, '-c', PROBE, *probe_args,
                           input=payload, timeout=timeout)

        health = probe_run('health', '/health', str(budget), timeout=budget + 60)
        require(json.loads(command('docker', 'inspect', name))[0]['State']['Running'], 'Native server exited')
        require(json.loads(health) == {'status': 'ok'}, 'Unexpected server health response')
        evidence = {'args': server['args'], 'model': identity, 'health': json.loads(health),
                    'confinement': confinement, 'imageId': inspected['Image'], 'readinessSeconds': time.monotonic() - started}

        def request(endpoint, payload):
            return probe_run('post', endpoint, payload=json.dumps(payload))

        if role == 'embedding':
            response = json.loads(request('/v1/embeddings', {'model': model['servedModel'], 'input': ['検証用の文章です。', '別の文章です。']}))
            evidence['embedding'] = check_embedding(response)
            (directory / 'embedding-response.json').write_text(json.dumps(response) + '\n')
        else:
            payload = {'model': model['servedModel'], 'messages': [{'role': 'user', 'content': '「確認完了」とだけ回答してください。'}],
                       'temperature': 0, 'seed': 0, 'max_tokens': 32}
            response = json.loads(request('/v1/chat/completions', payload))
            stream = request('/v1/chat/completions', dict(payload, stream=True))
            evidence['chat'] = check_chat(response, stream)
            (directory / 'chat-response.json').write_text(json.dumps(response, ensure_ascii=False) + '\n')
            (directory / 'chat-stream.txt').write_text(stream)
        return evidence
    finally:
        if created:
            logs = subprocess.run(['docker', 'logs', name], capture_output=True, text=True, timeout=20)
            (directory / (role + '-server.log')).write_text(logs.stdout + logs.stderr)
            command('docker', 'rm', '-f', name, timeout=30)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    target = parser.add_mutually_exclusive_group(required=True)
    target.add_argument('--image', help='Published, pinned multi-platform image')
    target.add_argument('--candidate', help='Locally built candidate image before publication')
    parser.add_argument('--architecture', choices=['amd64', 'arm64'], required=True)
    parser.add_argument('--model-cache', type=Path, required=True)
    parser.add_argument('--receipt', type=Path, required=True)
    args = parser.parse_args()
    verifier_sha256 = file_sha256(Path(__file__))
    require(not args.receipt.exists(), 'Use a fresh runtime receipt path')
    policy = json.loads(POLICY.read_text())
    provenance = json.loads(PROVENANCE.read_text())
    require(policy['mode'] == 'strict-no-exceptions', 'Unreviewed llama.cpp policy')
    require(bool(args.candidate) or args.image == policy['image'], 'Unreviewed llama.cpp image')
    native = native_architecture(command('docker', 'info', '--format', '{{.Architecture}}'))
    require(native == args.architecture, 'Native CPU runtime verification cannot use cross-architecture emulation')
    upstream = provenance['binarySourceImages'][args.architecture]
    if args.candidate:
        image = args.candidate
    else:
        image = args.image
        manifests = json.loads(command('docker', 'buildx', 'imagetools', 'inspect', image, '--raw'))['manifests']
        selected = [m for m in manifests if m.get('platform', {}).get('architecture') == args.architecture and m.get('platform', {}).get('os') == 'linux']
        require(len(selected) == 1 and image.split('@')[0] + '@' + selected[0]['digest'] == policy['platformImages'][args.architecture],
                'Pinned multi-platform image differs from reviewed native manifest')
        command('docker', 'pull', '--platform', 'linux/' + args.architecture, image)
    inspected = json.loads(command('docker', 'image', 'inspect', image))[0]
    labels = inspected['Config'].get('Labels') or {}
    require(inspected['Architecture'] == args.architecture and inspected['Os'] == 'linux'
            and inspected['Config']['Entrypoint'] == policy['imageEntrypoint']
            and inspected['Config'].get('User') == '10001:10001'
            and labels.get('io.videoq.llamacpp.upstream.image') == upstream
            and (args.candidate or (labels.get('org.opencontainers.image.revision') == policy['sourceRevision']
                                    and upstream == policy['upstreamImages'][args.architecture])), 'Native image provenance differs')
    command('docker', 'pull', PROBE_IMAGE, timeout=300)
    inputs = render_inputs()
    require(sorted(s['name'] for s in inputs['servers']) == ['chat', 'embedding']
            and (args.candidate or all(s['image'] == image for s in inputs['servers'])), 'Chart CPU image differs from native verification target')
    args.receipt.parent.mkdir(parents=True, exist_ok=True)
    cache = args.model_cache.resolve()
    cache.mkdir(parents=True, exist_ok=True)
    servers = {server['name']: exercise(image, args.architecture, server, inputs['models'][server['name']], cache, args.receipt.parent)
               for server in inputs['servers']}
    require(file_sha256(Path(__file__)) == verifier_sha256, 'Native verifier source changed during execution')
    receipt = {'schemaVersion': 1, 'engine': 'llamacpp', 'image': image, 'architecture': args.architecture,
               'nativeArchitecture': native, 'upstreamImage': upstream, 'candidate': bool(args.candidate),
               'candidateConfigDigest': inspected['Id'], 'verifierSha256': verifier_sha256, 'servers': servers}
    if not args.candidate:
        receipt.update(platformImage=policy['platformImages'][args.architecture], sourceRevision=policy['sourceRevision'])
    args.receipt.write_text(json.dumps(receipt, indent=2, ensure_ascii=False) + '\n')
    print(json.dumps({'status': 'passed', 'image': image, 'architecture': args.architecture, 'servers': list(servers)}))


if __name__ == '__main__':
    main()
