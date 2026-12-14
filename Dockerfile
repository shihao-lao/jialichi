FROM node:24-bookworm-slim AS build
WORKDIR /srv
COPY package*.json ./
RUN npm ci --no-audit --no-fund --fetch-retries=2
COPY tsconfig.json ./
COPY server/src server/src
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /srv
ENV NODE_ENV=production HOST=0.0.0.0
COPY --from=build /srv/node_modules node_modules
COPY --from=build /srv/dist dist
COPY server/migrations server/migrations
USER node
CMD ["node", "dist/main.js"]
