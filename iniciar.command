#!/usr/bin/env bash
# Mac/Linux: dê dois cliques (ou rode ./iniciar.sh no Terminal).
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "O Node.js não está instalado. Baixe a versão LTS em https://nodejs.org e rode de novo."; exit 1
fi
[ -d node_modules ] || npm ci --omit=dev --no-audit --no-fund || exit 1
( sleep 4; (command -v open >/dev/null && open http://localhost:3000/sistema) || xdg-open http://localhost:3000/sistema >/dev/null 2>&1 ) &
exec node server/index.js
