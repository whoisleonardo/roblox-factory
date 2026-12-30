@echo off
rem Liga o projeto e abre o estudio, que desenha os videos com a placa de video.
cd /d "%~dp0"
docker info >nul 2>&1
if errorlevel 1 (
  echo Abrindo o Docker Desktop...
  start "" "%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
)
:docker
docker info >nul 2>&1
if errorlevel 1 (
  timeout /t 3 /nobreak >nul
  goto docker
)
docker compose up -d --build
if errorlevel 1 (
  echo.
  echo O projeto nao subiu. Copie o erro acima.
  pause
  exit /b 1
)
echo Esperando o projeto responder...
:espera
curl -s -o nul -f http://localhost:8000/estudio
if errorlevel 1 (
  timeout /t 2 /nobreak >nul
  goto espera
)
start "" http://localhost:8000/estudio
