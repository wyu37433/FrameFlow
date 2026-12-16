FROM node:24-bookworm-slim AS build
WORKDIR /studio
COPY package*.json ./
RUN npm ci
COPY index.html ./
COPY src src
COPY server/balance.js server/presets.js server/performance.js ./server/
COPY public public
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim
WORKDIR /studio
COPY --from=build /studio/node_modules ./node_modules
COPY --from=build /studio/dist ./dist
COPY package.json ./
COPY server ./server
RUN mkdir uploads && chown node:node uploads
USER node
ENV HOST=0.0.0.0 PORT=4831 NODE_ENV=production
EXPOSE 4831
CMD ["node","server/index.js"]
