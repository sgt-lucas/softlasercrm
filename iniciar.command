#!/usr/bin/env bash
# Mac/Linux: dê dois cliques (ou rode ./iniciar.sh no Terminal).
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "O Node.js não está instalado. Baixe a versão LTS em https://nodejs.org e rode de novo."; exit 1
fi
# Reinstala os componentes quando faltam ou quando a versão nova traz componentes novos.
if [ ! -d node_modules ] || ! cmp -s package-lock.json node_modules/.versao-componentes; then
  npm ci --omit=dev --no-audit --no-fund || exit 1
  cp package-lock.json node_modules/.versao-componentes
fi
( sleep 4; (command -v open >/dev/null && open http://localhost:3000/sistema) || xdg-open http://localhost:3000/sistema >/dev/null 2>&1 ) &
exec node server/index.js
