FROM nginx:1.30.8-alpine AS nginx-base

RUN apk upgrade --no-cache

FROM nginx-base AS brotli-module

ARG NGINX_BROTLI_REF=53e0fb55f250f48fe80c0ddbf6c0f7103cdbaae1

RUN apk add --no-cache build-base curl linux-headers openssl-dev pcre2-dev zlib-dev \
    && mkdir /src \
    && curl -fsSL "https://nginx.org/download/nginx-${NGINX_VERSION}.tar.gz" | tar -xz -C /src \
    && curl -fsSL "https://codeload.github.com/google/ngx_brotli/tar.gz/${NGINX_BROTLI_REF}" | tar -xz -C /src \
    && cd "/src/nginx-${NGINX_VERSION}" \
    && nginx_configure_args="$(nginx -V 2>&1 | sed -n 's/^configure arguments: //p')" \
    && eval "./configure ${nginx_configure_args} --add-dynamic-module=/src/ngx_brotli-${NGINX_BROTLI_REF}/static" \
    && make -j2 modules \
    && cp objs/ngx_http_brotli_static_module.so /tmp/ \
    && cp "/src/ngx_brotli-${NGINX_BROTLI_REF}/LICENSE" /tmp/ngx_brotli-LICENSE

FROM node:22-bookworm-slim AS build

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"

RUN corepack enable

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json ./
COPY apps/backend/package.json apps/backend/package.json
COPY apps/frontend/package.json apps/frontend/package.json

RUN pnpm install --frozen-lockfile

COPY . .

ARG VITE_API_BASE_URL=""
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL

RUN pnpm --filter @railroad/frontend build

FROM nginx-base AS runtime

COPY --from=brotli-module /tmp/ngx_http_brotli_static_module.so /usr/lib/nginx/modules/
COPY --from=brotli-module /tmp/ngx_brotli-LICENSE /usr/share/licenses/ngx_brotli/LICENSE

RUN sed -i '1iload_module /usr/lib/nginx/modules/ngx_http_brotli_static_module.so;' /etc/nginx/nginx.conf

COPY apps/frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/frontend/dist /usr/share/nginx/html

EXPOSE 80
