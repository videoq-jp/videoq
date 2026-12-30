FROM cgr.dev/chainguard/wolfi-base:latest@sha256:0832f44406b8c9adac5783a829e2cae1daa7a7f32f56e61135f13151995385fc AS ffmpeg-build
RUN apk add --no-cache build-base nasm curl xz zlib-dev lame-dev
ARG FFMPEG_VERSION=9.1
ARG FFMPEG_SHA256=1a4d394ae63d190a526cd052eb4415c156b5c5e2df37efab41a7de0b8fde2433
RUN curl -fsSL "https://ffmpeg.org/releases/ffmpeg-${FFMPEG_VERSION}.tar.xz" -o /tmp/ffmpeg.tar.xz \
    && echo "$FFMPEG_SHA256  /tmp/ffmpeg.tar.xz" | sha256sum -c - \
    && tar -xJf /tmp/ffmpeg.tar.xz -C /tmp \
    && cd "/tmp/ffmpeg-${FFMPEG_VERSION}" \
    && printf '%s\n' "--package-metadata='{\"type\":\"generic\",\"name\":\"ffmpeg\",\"version\":\"${FFMPEG_VERSION}\",\"vendor\":\"FFmpeg\",\"license\":\"LGPL-2.1-or-later\",\"sourceRepo\":\"https://git.ffmpeg.org/ffmpeg.git\"}'" > /tmp/ffmpeg-package.rsp \
    && ./configure --extra-ldflags=-Wl,@/tmp/ffmpeg-package.rsp --prefix=/opt/ffmpeg --disable-autodetect --disable-doc --disable-debug \
       --disable-ffplay --disable-network \
       --disable-filters --enable-filter=abuffer,abuffersink,aformat,anull,aresample,buffer,buffersink,color,dynaudnorm,format,null,scale,sine,testsrc \
       --disable-filter=adrawgraph,dctdnoiz,drawgraph,headphone,removelogo,showfreqs,showvolume,stereo3d,v360,waveform --disable-demuxer=rtsp --disable-protocols \
       --enable-protocol=file,pipe --enable-libmp3lame --enable-zlib --disable-shared --enable-static --enable-small \
    && make -j2 && make install \
    && mkdir -p /opt/ffmpeg/share/doc \
    && cp COPYING.LGPLv2.1 /opt/ffmpeg/share/doc/LICENSE \
    && printf 'Source: https://ffmpeg.org/releases/ffmpeg-%s.tar.xz\nSHA256: %s\n' "$FFMPEG_VERSION" "$FFMPEG_SHA256" > /opt/ffmpeg/share/doc/source

RUN test ! -e "/tmp/ffmpeg-${FFMPEG_VERSION}/libavformat/rtsp.o"
RUN cd "/tmp/ffmpeg-${FFMPEG_VERSION}" && for o in libavfilter/f_drawgraph.o libavfilter/vf_v360.o libavfilter/vf_stereo3d.o libavfilter/avf_showfreqs.o libavfilter/avf_showvolume.o libavfilter/vf_removelogo.o libavfilter/vf_waveform.o libavfilter/af_headphone.o libavfilter/vf_dctdnoiz.o; do test -e "${o%.o}.c" && test ! -e "$o" || exit 1; done

FROM ghcr.io/astral-sh/uv:0.14.0@sha256:63f073253f2826c7776cfd6072c08003422c4ada0ed87c7edc734ad2358f2c7f AS uv
FROM python:3.12.16-slim-trixie@sha256:df5f432ededef71dda688441d1e57f631b2427541ac6cce5cf65da41745d3f76 AS dependencies
COPY --from=uv /uv /usr/local/bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev && python -m pip uninstall --yes pip && rm /usr/local/bin/uv
RUN rm -f /usr/local/lib/python3.12/lib-dynload/readline*.so /usr/local/lib/python3.12/lib-dynload/_uuid*.so /usr/local/lib/python3.12/lib-dynload/_tkinter*.so

FROM cgr.dev/chainguard/wolfi-base:latest@sha256:0832f44406b8c9adac5783a829e2cae1daa7a7f32f56e61135f13151995385fc
RUN apk add --no-cache python-3.12 zlib sqlite-libs libstdc++ libgomp lame-libs \
    'openssl-4.0-libcrypto>=4.0.4-r0' 'openssl-4.0-libssl>=4.0.4-r0' \
    && mkdir -p /usr/local/bin \
    && ln -s /usr/bin/python3.12 /usr/local/bin/python \
    && ln -s /usr/bin/python3.12 /usr/local/bin/python3 \
    && ln -s /usr/bin/python3.12 /usr/local/bin/python3.12 \
    && rm -f /bin/busybox /usr/bin/busybox /sbin/apk /usr/bin/apk
COPY --from=dependencies /app/.venv /app/.venv
COPY --from=ffmpeg-build /opt/ffmpeg/bin/ /usr/local/bin/
COPY --from=ffmpeg-build /opt/ffmpeg/share/doc/ /usr/share/doc/videoq-ffmpeg/
WORKDIR /app
COPY LICENSE /usr/share/licenses/videoq/LICENSE
COPY server.py transcription_core.py provision.py provision_audio.py audio_guard.py orjson_overlay.py ./
COPY security/verify_sqlite.py /app/verify_sqlite.py
COPY security/fts5-secure-delete.db /app/fts5-secure-delete.db
COPY security/verify_zlib.py /app/verify_zlib.py
COPY security/verify_ffmpeg.py /app/verify_ffmpeg.py
USER 10001:10001
ENV PATH="/app/.venv/bin:/usr/local/bin:$PATH" PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 \
    HOME=/tmp HF_HUB_OFFLINE=1 HF_HUB_DISABLE_TELEMETRY=1 DO_NOT_TRACK=1
RUN ["/usr/local/bin/python", "/app/verify_sqlite.py"]
RUN ["/usr/local/bin/python", "/app/verify_zlib.py"]
RUN ["/usr/local/bin/python", "/app/verify_ffmpeg.py"]
ENTRYPOINT []
EXPOSE 8080
CMD ["python", "-m", "uvicorn", "server:app", "--host", "0.0.0.0", "--port", "8080", "--no-access-log"]
