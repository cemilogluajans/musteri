# Tek Dockerfile, üç hedef: api, worker, control
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /app

FROM base AS build
ARG API_INTERNAL_URL=http://api:4000
ENV API_INTERNAL_URL=$API_INTERNAL_URL
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @mk/db build && pnpm --filter @mk/shared build \
 && pnpm --filter @mk/ai build && pnpm --filter @mk/demo-templates build \
 && pnpm --filter @mk/api build && pnpm --filter @mk/worker build && pnpm --filter @mk/demos build \
 && NEXT_TELEMETRY_DISABLED=1 pnpm --filter @mk/control build

FROM base AS api
ENV NODE_ENV=production
COPY --from=build /app /app
EXPOSE 4000
CMD ["sh", "-c", "pnpm --filter @mk/db migrate:deploy && node apps/api/dist/main.js"]

FROM base AS worker
ENV NODE_ENV=production CHROME_PATH=/usr/bin/chromium-browser
RUN apk add --no-cache chromium
COPY --from=build /app /app
CMD ["node", "apps/worker/dist/main.js"]

FROM base AS demos
ENV NODE_ENV=production
COPY --from=build /app /app
EXPOSE 4100
CMD ["node", "apps/demos/dist/server.js"]

FROM node:22-alpine AS control
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build /app/apps/control/.next/standalone ./
COPY --from=build /app/apps/control/.next/static ./apps/control/.next/static
EXPOSE 3000
CMD ["node", "apps/control/server.js"]
