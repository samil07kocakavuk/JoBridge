FROM node:20-alpine AS web-builder
WORKDIR /app/web
COPY web/package*.json ./
RUN npm ci --ignore-scripts
COPY web/ ./
RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY server/package*.json ./server/
RUN cd server && npm ci --omit=dev --ignore-scripts

COPY server/ ./server/
COPY db/migrations/ ./db/migrations/
COPY db/security/ ./db/security/
COPY --from=web-builder /app/web/dist ./web/dist/

RUN mkdir -p /app/server/uploads/profile /app/server/uploads/company /app/server/uploads/cv \
  && chown -R node:node /app/server/uploads

USER node
WORKDIR /app/server
EXPOSE 3100

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:3100/health/db').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["sh", "-c", "node scripts/migrate.js && (node scripts/apply-roles.js --optional || true) && (node scripts/seed-mock-jobs.js || true) && (node scripts/import-research-rss.js || true) && node src/index.js"]
