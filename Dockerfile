# The whole app in one image, for running it on your own computer. The live site does not use this:
# Render builds from the source, as set out in render.yaml.

FROM node:22-alpine AS base
WORKDIR /app
RUN corepack enable
# Only what decides the dependencies, so changing code does not install them again.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/

FROM base AS build
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

# What the server needs to run, without the build tools.
FROM base AS dependencies
RUN pnpm install --frozen-lockfile --prod --filter "@tarnfield/api..."

FROM node:22-alpine
WORKDIR /app
COPY --from=dependencies /app ./
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/web/dist apps/web/dist
COPY apps/api/drizzle apps/api/drizzle
COPY apps/api/samples apps/api/samples
USER node
EXPOSE 3000
HEALTHCHECK --interval=5s --timeout=3s --start-period=30s --retries=12 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT ?? 3000}/api/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/api/dist/main.js"]
