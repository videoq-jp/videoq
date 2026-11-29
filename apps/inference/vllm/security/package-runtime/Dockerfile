# Build context is an isolated directory containing this recipe and fetch.py's
# verified payloads/ output. BuildKit and --network=none are required.
FROM --platform=linux/amd64 vllm/vllm-openai@sha256:91ee972ab751fb7180bc71c175865e36b091686600dca783d52b2511399810b3
RUN --network=none --mount=type=bind,source=.,target=/videoq-candidate,readonly \
    --mount=type=tmpfs,target=/tmp --mount=type=tmpfs,target=/run \
    PYTHONDONTWRITEBYTECODE=1 python3 /videoq-candidate/apply.py \
      /videoq-candidate/payloads /opt/videoq-package-runtime.json
# Retain the upstream entrypoint/default user until canonical non-root runtime
# validation. This artifact is a candidate, not an adopted serving reference.
