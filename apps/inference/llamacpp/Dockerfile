# Exact upstream ELF provenance; native platform is selected by the hosted matrix.
ARG UPSTREAM_IMAGE=ghcr.io/ggml-org/llama.cpp@sha256:181ebfa64413d71bb941175b0691dec12fb32021b5be77cb8ab6a54c38a5c4ca
FROM ${UPSTREAM_IMAGE} AS upstream

FROM cgr.dev/chainguard/wolfi-base:latest@sha256:0832f44406b8c9adac5783a829e2cae1daa7a7f32f56e61135f13151995385fc AS assembled
ARG TARGETARCH
ARG UPSTREAM_IMAGE
RUN case "$TARGETARCH:$UPSTREAM_IMAGE" in \
      amd64:ghcr.io/ggml-org/llama.cpp@sha256:181ebfa64413d71bb941175b0691dec12fb32021b5be77cb8ab6a54c38a5c4ca|\
      arm64:ghcr.io/ggml-org/llama.cpp@sha256:7a95296c159e6352d46a8d138dc40625d017e42289500abcb33356e1ada7a23c) ;; \
      *) echo 'Unapproved upstream platform/digest' >&2; exit 1 ;; \
    esac \
    && apk add --no-cache wolfi-baselayout glibc libgcc libstdc++ libgomp so:libssl.so.3 so:libcrypto.so.3
# Copy the official server, its tool binary and shared libraries byte-for-byte.
COPY --from=upstream /app/ /app/
COPY apps/inference/llamacpp/provenance.json /usr/share/doc/videoq-llamacpp/provenance.json
# Same listener defaults as the official image; the chart passes its own arguments.
ENV LLAMA_ARG_HOST=0.0.0.0 LLAMA_ARG_PORT=8080 LD_LIBRARY_PATH=/app
WORKDIR /app
# Loader tracing proves the final executable's runtime closure. Saved output is provenance, not a VEX waiver.
RUN LD_TRACE_LOADED_OBJECTS=1 /app/llama-server > /usr/share/doc/videoq-llamacpp/linked-libraries.txt \
    && ! grep -q 'not found' /usr/share/doc/videoq-llamacpp/linked-libraries.txt \
    && /app/llama-server --help > /usr/share/doc/videoq-llamacpp/help.txt 2>&1 \
    && grep -q -- '--model' /usr/share/doc/videoq-llamacpp/help.txt

FROM assembled AS runtime
ARG UPSTREAM_IMAGE
LABEL org.opencontainers.image.source="https://github.com/videoq-jp/videoq" \
      io.videoq.llamacpp.upstream.image="${UPSTREAM_IMAGE}" \
      io.videoq.llamacpp.upstream.revision="8e23278c7c36f4429fb237467d50e2935a91e655"
# Remove packages rather than files, so the SBOM stays truthful. Keep the glibc
# post-commit hook result, then drop BusyBox, apk and every shell.
RUN mkdir /tmp/runtime-cleanup \
    && cp "$(command -v busybox)" /tmp/runtime-cleanup/busybox \
    && mv /etc/apk/commit_hooks.d/ldconfig-commit.sh /tmp/runtime-cleanup/ldconfig-commit.sh \
    && apk del --purge wolfi-base busybox apk-tools \
    && /tmp/runtime-cleanup/busybox sh /tmp/runtime-cleanup/ldconfig-commit.sh post-commit \
    && /tmp/runtime-cleanup/busybox mv /tmp/runtime-cleanup/ldconfig-commit.sh /etc/apk/commit_hooks.d/ldconfig-commit.sh \
    && /tmp/runtime-cleanup/busybox rm -rf /usr/bin/apk /sbin/apk /bin/sh /bin/ash /bin/bash /bin/busybox /usr/bin/busybox /tmp/runtime-cleanup
USER 10001:10001
ENTRYPOINT ["/app/llama-server"]
CMD []
