# Patched llama.cpp CPU runtime: the exact reviewed upstream platform image plus
# Ubuntu security updates from a dated archive snapshot. Nothing is compiled or
# copied in; the upstream entrypoint and source revision label are inherited.
# UPSTREAM_IMAGE must be the platformImages entry of
# apps/inference/llamacpp/security/runtime-pins.json for the build architecture.
ARG UPSTREAM_IMAGE
FROM ${UPSTREAM_IMAGE}
ARG UBUNTU_SNAPSHOT
# pebble ships in the ubuntu:26.04 base layer (rockcraft) and is never executed:
# the chart runs the image entrypoint /app/llama-server only.
RUN test -n "$UBUNTU_SNAPSHOT" \
    && apt-get --snapshot "$UBUNTU_SNAPSHOT" update \
    && DEBIAN_FRONTEND=noninteractive apt-get --snapshot "$UBUNTU_SNAPSHOT" -y \
       -o Dpkg::Options::=--force-confold upgrade \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/* /var/cache/apt/archives/*.deb /usr/bin/pebble /var/lib/pebble
