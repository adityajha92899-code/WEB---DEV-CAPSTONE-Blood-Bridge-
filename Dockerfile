# Stage 1: Build React frontend
FROM node:20-alpine AS client-build
WORKDIR /app
COPY package*.json ./
RUN npm ci || npm install
COPY index.html vite.config.js ./
COPY shared ./shared
COPY src ./src
RUN npm run build

# Stage 2: Production Node.js API + built SPA
FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY server/package*.json ./server/
RUN cd server && (npm ci --omit=dev || npm install --omit=dev)

COPY shared ./shared
COPY server ./server
COPY --from=client-build /app/dist ./dist

EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/api/health || exit 1

CMD ["node", "server/src/index.js"]
