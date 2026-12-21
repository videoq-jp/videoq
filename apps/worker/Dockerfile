# SQS worker Lambda container image (linux/arm64).
FROM ghcr.io/astral-sh/uv:0.14.0@sha256:63f073253f2826c7776cfd6072c08003422c4ada0ed87c7edc734ad2358f2c7f AS uv
FROM public.ecr.aws/lambda/python:3.14@sha256:3ec108c3e910eadd0b2a04ca3189a5932a3c657d18fa533d9b70f34009c9066f AS lambda-base

# CPython has published the source fix, but not Python 3.14.11 or its AWS image.
# Build only the reviewed extension against this exact runtime's own headers.
# Compiler packages stay in this disposable stage.
FROM lambda-base AS hashlib-backport
RUN dnf install -y gcc openssl-devel && dnf clean all
COPY security/cpython-hashlib /src/hashlib-backport
RUN python /src/hashlib-backport/build.py --output /out

# Preserve the supplier's Lambda-compatible codec set. Retain the unchanged
# daily archive in our dependency release; checksum pins, not the tag, are trust.
# GNU objcopy and download/extraction tools stay in this disposable stage.
FROM hashlib-backport AS ffmpeg-package
ARG TARGETARCH
COPY security/ffmpeg-lambda/download.py security/ffmpeg-lambda/package.py security/ffmpeg-lambda/pins.json /src/ffmpeg-package/
RUN python /src/ffmpeg-package/download.py --architecture "${TARGETARCH}" --output /tmp/ffmpeg.tar.xz \
    && python /src/ffmpeg-package/package.py --architecture "${TARGETARCH}" --archive /tmp/ffmpeg.tar.xz --output /ffmpeg-out

FROM lambda-base AS lambda-local
COPY --from=hashlib-backport /out /opt/videoq-runtime/hashlib-backport
COPY security/cpython-hashlib/build.py /tmp/install-hashlib-backport.py
RUN python /tmp/install-hashlib-backport.py --install /opt/videoq-runtime/hashlib-backport \
    && rm /tmp/install-hashlib-backport.py

# BEGIN managed pip
ARG PIP_VERSION=26.3.1
ARG PIP_URL=https://files.pythonhosted.org/packages/81/58/267b69da183283de67d6f1567dca30b7725f556a5a96451a096e426097e4/pip-26.3.1-py3-none-any.whl
ARG PIP_SHA256=5a08f47025d7d2502ca1434017098ba9ad26ab253cbfde8065aa4accc0d22afb
RUN python -c 'import hashlib,os,pathlib,sys,urllib.request; b=urllib.request.urlopen(os.environ["PIP_URL"],timeout=60).read(); sys.exit("pip integrity mismatch") if hashlib.sha256(b).hexdigest()!=os.environ["PIP_SHA256"] else None; pathlib.Path("/tmp/pip-"+os.environ["PIP_VERSION"]+"-py3-none-any.whl").write_bytes(b)' \
    && PYTHONPATH="/tmp/pip-${PIP_VERSION}-py3-none-any.whl" python -m pip install --no-deps --no-index "/tmp/pip-${PIP_VERSION}-py3-none-any.whl" \
    && rm "/tmp/pip-${PIP_VERSION}-py3-none-any.whl" \
    && python -c 'import os,pip,sys; sys.exit(0 if pip.__version__==os.environ["PIP_VERSION"] else 1)'
# END managed pip
# AWS publishes the patch level of its managed runtime on its own schedule.
# Pin the reviewed image digest and verify the supported release line; CI also
# runs native media tests in this exact image and reports its actual patch level.
ARG PYTHON_VERSION=3.14.10
RUN python -c "import sys; print('AWS Lambda Python:', sys.version); assert sys.version_info[:2] == tuple(map(int, '${PYTHON_VERSION}'.split('.')[:2]))"
COPY --from=uv /uv /usr/local/bin/uv

# The upstream LGPL static executables target glibc >= 2.28 (Lambda uses 2.34).
COPY --from=ffmpeg-package /ffmpeg-out/ffmpeg /ffmpeg-out/ffprobe /usr/local/bin/
COPY --from=ffmpeg-package /ffmpeg-out/LICENSE.txt /ffmpeg-out/source.json /usr/share/doc/videoq-ffmpeg/
RUN dnf install -y libstdc++ && dnf clean all \
    && ffmpeg -version >/dev/null && ffprobe -version >/dev/null

# Lambda base images can lag Amazon Linux security advisories.
RUN dnf upgrade -y --releasever=latest && dnf clean all

# DNF updates /usr/lib64, but AWS also bundles a separate SQLite under
# /var/lang/lib. Preserve its SONAME paths while selecting the verified patched
# RPM; a fresh Python process proves which native library it actually loads.
COPY security/verify_lambda_sqlite.py /opt/videoq-runtime/sqlite/verify_lambda_sqlite.py
RUN python /opt/videoq-runtime/sqlite/verify_lambda_sqlite.py --install

COPY pyproject.toml uv.lock README.md ./
COPY worker_python ./worker_python
COPY handler.py ./

# Resolve nothing at deploy time. Hash checking covers all transitive wheels;
# source distributions and their build/install hooks are never executed.
RUN uv export --quiet --locked --no-dev --no-emit-project --format requirements-txt --output-file /tmp/requirements.txt \
    && pip install --no-cache-dir --require-hashes --only-binary=:all: -r /tmp/requirements.txt \
    && rm /tmp/requirements.txt

# Keep the native regression probe in the image for isolated CI/Operations runs.
COPY security/verify_lambda_ffmpeg.py security/verify_ffmpeg.py security/ffmpeg-lambda/pins.json /opt/videoq-runtime/ffmpeg/
RUN python /opt/videoq-runtime/ffmpeg/verify_lambda_ffmpeg.py

# Lambda handler: handler.handler
CMD ["handler.handler"]

# Lambda supplies its Runtime API. Keep the emulator and installation tools in
# the explicit local target, but remove their unused vendored packages/binaries
# from the deployed filesystem. In particular, pip carries a separate, older
# certifi/urllib3/msgpack/setuptools vendor tree despite the application lockfile.
FROM lambda-local AS production
RUN python -m pip uninstall --yes pip \
    && rm -f /usr/local/bin/uv /usr/local/bin/aws-lambda-rie \
    && python -c 'import handler, awslambdaric, importlib.util; assert importlib.util.find_spec("pip") is None'
