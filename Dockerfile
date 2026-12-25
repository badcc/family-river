FROM node:22-alpine
# Photos and recordings go through git in pieces, not whole, so that a small server can take them
RUN apk add --no-cache git tini && mkdir /data && chown node /data && git config --system core.bigFileThreshold 1m \
  && git config --system pack.threads 1 && git config --system pack.windowMemory 16m && git config --system gc.auto 1000
WORKDIR /app
COPY *.mjs package.json ./
COPY src/read.js src/
COPY dist dist
USER node
VOLUME /data
CMD ["tini", "node", "--max-old-space-size=128", "site.mjs"]
