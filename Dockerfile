FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production TZ=America/Sao_Paulo
RUN apk add --no-cache tzdata
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY server ./server
COPY public ./public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- "http://127.0.0.1:${PORT:-3000}/api/saude" || exit 1
# Plano de 512 MB no Render: deixa o Node usar até ~384 MB (o padrão parava em ~256 MB).
ENV NODE_OPTIONS="--max-old-space-size=384"
CMD ["node", "server/index.js"]
