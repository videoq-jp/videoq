# BEGIN shared OpenSSL security
FROM node:26.15.1-alpine3.24@sha256:dd6f241b9c59c6b93629e3b597f4581a834bce342b9834a68cd6cb264abe113f AS openssl-security-base
ARG OPENSSL_SECURITY_REFRESH=2026-12-05
RUN test -n "$OPENSSL_SECURITY_REFRESH" && apk upgrade --no-cache zlib
# Keep the stable BusyBox TLS client while using signed official OpenSSL packages.
RUN apk add --no-cache --upgrade 'busybox>=1.37.0-r32' 'busybox-binsh>=1.37.0-r32' 'ssl_client>=1.37.0-r32'
RUN apk add --no-cache --upgrade \
    --repository https://dl-cdn.alpinelinux.org/alpine/edge/main \
    'libssl3=3.5.10-r0' 'libcrypto3=3.5.10-r0'
# END shared OpenSSL security

FROM openssl-security-base AS build

# BEGIN managed npm
ARG NPM_VERSION=12.2.3
ARG NPM_URL=https://registry.npmjs.org/npm/-/npm-12.2.3.tgz
ARG NPM_INTEGRITY=sha512-ovmNRRe76Jvcp1E6iOePQ6H9Zr4XMOrqgfaeGNhtRvP3XSl2Lo/a9C1N5/jRlLLrsqCem/omgGdZHpZ5a6yn1Q==
RUN node --input-type=module -e 'import {createHash} from "node:crypto"; import {writeFileSync} from "node:fs"; const r=await fetch(process.env.NPM_URL); if(!r.ok) throw new Error("npm download failed"); const b=Buffer.from(await r.arrayBuffer()); if("sha512-"+createHash("sha512").update(b).digest("base64")!==process.env.NPM_INTEGRITY) throw new Error("npm integrity mismatch"); writeFileSync("/tmp/npm.tgz",b)' \
    && mkdir -p /opt/verified-npm \
    && tar -xzf /tmp/npm.tgz -C /opt/verified-npm --strip-components=1 \
    && ln -sf /opt/verified-npm/bin/npm-cli.js /usr/local/bin/npm \
    && ln -sf /opt/verified-npm/bin/npx-cli.js /usr/local/bin/npx \
    && rm /tmp/npm.tgz \
    && test "$(npm --version)" = "$NPM_VERSION"
# END managed npm

WORKDIR /workspace

ARG VITE_DEPLOYMENT_EDITION=onprem
ENV VITE_DEPLOYMENT_EDITION=${VITE_DEPLOYMENT_EDITION}

ARG VITE_API_URL=/api
ENV VITE_API_URL=${VITE_API_URL}
ARG VITE_USE_S3_STORAGE=true
ENV VITE_USE_S3_STORAGE=${VITE_USE_S3_STORAGE}
ARG VITE_MAX_VIDEO_UPLOAD_SIZE_MB=500
ENV VITE_MAX_VIDEO_UPLOAD_SIZE_MB=${VITE_MAX_VIDEO_UPLOAD_SIZE_MB}
ARG VITE_OPERATOR_NAME=""
ENV VITE_OPERATOR_NAME=${VITE_OPERATOR_NAME}
ARG VITE_OPERATOR_REPRESENTATIVE=""
ENV VITE_OPERATOR_REPRESENTATIVE=${VITE_OPERATOR_REPRESENTATIVE}
ARG VITE_OPERATOR_EMAIL=""
ENV VITE_OPERATOR_EMAIL=${VITE_OPERATOR_EMAIL}
ARG VITE_OPERATOR_ADDRESS=""
ENV VITE_OPERATOR_ADDRESS=${VITE_OPERATOR_ADDRESS}
ARG VITE_OPERATOR_PHONE=""
ENV VITE_OPERATOR_PHONE=${VITE_OPERATOR_PHONE}

COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/docs/package.json apps/docs/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/trpc/package.json packages/trpc/package.json
COPY packages/domain/package.json packages/domain/package.json
RUN npm ci --ignore-scripts --workspace @videoq/web --workspace @videoq/api

COPY apps/web apps/web
COPY apps/api apps/api
COPY packages/trpc packages/trpc
COPY packages/domain packages/domain
RUN npm run build --workspace @videoq/web
RUN if [ "$VITE_DEPLOYMENT_EDITION" = onprem ]; then node apps/web/scripts/check-onprem-build.mjs apps/web/dist; fi
RUN node apps/web/scripts/nginx-headers.mjs /tmp/security-headers.inc.template

FROM nginx:alpine@sha256:25a0ee122bb000ec1286aa01f6dd34c8e01fb1a2c730e723398c513093cdc2c8 AS runtime

# CVE-2026-140044: use the stable repository security revision.
RUN apk add --no-cache --upgrade 'busybox>=1.37.0-r32' 'busybox-binsh>=1.37.0-r32' 'ssl_client>=1.37.0-r32'

# Refresh the pinned base's Brotli, Expat and libxslt security fixes.
RUN apk add --no-cache --upgrade 'brotli-libs>=1.2.1-r0' 'libexpat>=2.10.0-r0' 'libxslt>=1.1.43-r4'
# Nothing in the runtime image, entrypoint or chart uses curl, so drop it and its only
# dependent library instead of shipping unfixed curl findings.
RUN apk del --no-cache curl libcurl && ! apk info --exists curl && ! apk info --exists libcurl
# Install official signed libraries; do not carry a local APK signer into runtime.
RUN apk add --no-cache --upgrade \
    --repository https://dl-cdn.alpinelinux.org/alpine/edge/main \
    'libssl3=3.5.10-r0' 'libcrypto3=3.5.10-r0'

# Keep later edge OpenSSL resolution from changing the stable BusyBox TLS client.
RUN apk info --exists 'busybox>=1.37.0-r32' 'busybox-binsh>=1.37.0-r32' 'ssl_client>=1.37.0-r32'

COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /tmp/security-headers.inc.template /etc/nginx/templates/security-headers.inc.template
COPY --chmod=755 apps/web/scripts/15-videoq-csp.envsh /docker-entrypoint.d/15-videoq-csp.envsh
ENV VIDEOQ_CSP_STORAGE_ORIGINS=""

COPY --from=build /workspace/apps/web/dist /usr/share/nginx/html
COPY LICENSE /usr/share/licenses/videoq/LICENSE

# Run as the unprivileged nginx user (uid 101) on a non-privileged port. The entrypoint
# renders templates into conf.d, and nginx needs writable cache and pid locations.
RUN sed -i -e 's|^pid .*|pid /tmp/nginx.pid;|' -e '/^user /d' /etc/nginx/nginx.conf \
 && chown -R nginx:nginx /etc/nginx/conf.d /var/cache/nginx
USER 101

EXPOSE 8080
