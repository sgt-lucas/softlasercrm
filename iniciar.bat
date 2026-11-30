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

rem Instala (ou reinstala) os componentes quando faltam ou quando a versão nova traz componentes novos.
set PRECISA=0
if not exist node_modules set PRECISA=1
if not exist node_modules\.versao-componentes set PRECISA=1
if exist node_modules\.versao-componentes (
  fc /b package-lock.json node_modules\.versao-componentes >nul 2>nul
  if errorlevel 1 set PRECISA=1
)
if "%PRECISA%"=="1" (
  echo  Preparando os componentes do sistema. Isso leva 1 ou 2 minutos...
  call npm ci --omit=dev --no-audit --no-fund
  if errorlevel 1 (
    echo  Nao foi possivel baixar os componentes. Confira a internet e tente de novo.
    pause
    exit /b 1
  )
  copy /y package-lock.json node_modules\.versao-componentes >nul
)


start "" cmd /c "timeout /t 4 >nul & start http://localhost:3000/sistema"
node server\index.js
pause
