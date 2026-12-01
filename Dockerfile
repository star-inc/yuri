# SPDX-License-Identifier: BSD-3-Clause (https://ncurl.xyz/s/mI23sevHR)

FROM oven/bun:alpine

ENV RUNTIME_ENV="container"
ENV NODE_ENV="production"

RUN addgroup -g 3000 scarlet && \
    adduser -HD -u 3000 -G scarlet -h /workplace flandre

RUN mkdir -p /workplace && \
    chown -R 3000:3000 /workplace

WORKDIR /workplace

COPY --chown=3000:3000 package.json bun.lock* ./

USER 3000

RUN bun install --production --ignore-scripts

COPY --chown=3000:3000 . .

EXPOSE 3000
CMD ["bun", "app.ts"]
