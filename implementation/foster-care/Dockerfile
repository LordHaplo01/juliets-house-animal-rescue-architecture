# The Foster Care image. It is built on the server, from a commit.
#
# Every test runs while the image is built. The last stage copies from both test
# stages, so if any test fails there is no image and nothing can be released.

FROM node:26.15.1-trixie-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS base
WORKDIR /app

# The packages that the application needs, without development tools
FROM base AS packages
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev && npm audit --omit=dev

# All tests, with a real PostgreSQL and a real browser. PostgreSQL refuses to run as root.
FROM base AS tested
ENV PLAYWRIGHT_BROWSERS_PATH=/browsers
# In the build, "localhost" can mean ::1, so 127.0.0.1 goes first.
ENV NODE_OPTIONS=--dns-result-order=ipv4first
RUN chown node:node /app
USER node
COPY --chown=node:node package.json package-lock.json .npmrc ./
RUN npm ci
# Install scripts are off, so the one step that this package needs is run by name.
RUN node "node_modules/@embedded-postgres/linux-$(node -p process.arch)/scripts/hydrate-symlinks.js"
USER root
RUN node node_modules/@playwright/test/cli.js install --with-deps --only-shell chromium
USER node
COPY --chown=node:node . .
RUN npm run check
RUN npm test
RUN npm run build
RUN npm run test:browser

# The backup and restore programs, in the same image that runs them on the server
FROM postgres:18.7-trixie@sha256:6ffe8a1f493d046f17c6ba72238347d9b9c63bf90d1dd385ecee394942eaf8bc AS backup-tested
COPY migrations /test/migrations
COPY server /test/server
USER postgres
RUN bash /test/server/test-backup.sh && touch /tmp/passed

FROM base AS assembled
COPY --from=packages /app/node_modules ./node_modules
COPY --from=tested /app/build ./build
COPY --from=backup-tested /tmp/passed /tmp/passed
COPY package.json ./
COPY migrations ./migrations
COPY scripts ./scripts
COPY server ./server
COPY workers ./workers
COPY src/lib/server/platform ./src/lib/server/platform
# Settings and the settings check need these two.
COPY src/lib/server/foster-care/metrics.ts ./src/lib/server/foster-care/metrics.ts
COPY src/lib/weight.ts ./src/lib/weight.ts
# The server chooses the account that runs this, so every account must be able to read it.
RUN chmod -R a+rX,go-w /app

FROM base
ENV NODE_ENV=production
COPY --from=assembled /app /app
USER node
EXPOSE 3000
CMD ["node", "build"]
