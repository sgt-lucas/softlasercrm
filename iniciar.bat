@echo off
chcp 65001 >nul
title Soft Laser CRM
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  O Node.js nao esta instalado neste computador.
  echo  Baixe a versao LTS em https://nodejs.org , instale com Avancar-Avancar e abra este arquivo de novo.
  echo.
  start "" https://nodejs.org/pt
  pause
  exit /b 1
)

if not exist node_modules (
  echo  Preparando o sistema pela primeira vez. Isso leva 1 ou 2 minutos...
  call npm ci --omit=dev --no-audit --no-fund
  if errorlevel 1 (
    echo  Nao foi possivel baixar os componentes. Confira a internet e tente de novo.
    pause
    exit /b 1
  )
)

start "" cmd /c "timeout /t 4 >nul & start http://localhost:3000/sistema"
node server\index.js
pause
