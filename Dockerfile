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
# Verificação de saúde (também usada na atualização sem parada do Coolify): a cada 5 s; no primeiro
# minuto as falhas não contam (o sistema ainda está ligando), e a primeira resposta boa já libera o tráfego.
HEALTHCHECK --interval=5s --timeout=3s --start-period=60s --retries=3 CMD wget -qO- "http://127.0.0.1:${PORT:-3000}/api/saude" || exit 1
# Memória do Node = 75% da memória do plano (lida do contêiner na hora de iniciar):
# 512 MB -> 384 MB, 2 GB -> 1536 MB. Para forçar outro valor, defina HEAP_MB no painel do Render.
COPY iniciar.sh ./
CMD ["sh", "iniciar.sh"]
