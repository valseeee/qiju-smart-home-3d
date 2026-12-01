@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
if not defined QIJU_PORT set "QIJU_PORT=8765"
if /i "%~1"=="--ai" set "COMPOSE_PROFILES=ai"
if /i "%~1"=="--demo" set "QIJU_PASSWORD=admin"
if /i "%~1"=="--blank" (
  set "COMPOSE_PROJECT_NAME=qiju-blank"
  set "QIJU_SEED=blank"
  set "QIJU_PORT=8767"
)
docker compose up --build -d --wait
if errorlevel 1 (
  echo 启动失败。请查看上方的 Docker 提示。
  pause
  exit /b 1
)
if /i "%~1"=="--ai" (
  docker compose exec -T language sh -c "ollama show $QIJU_OLLAMA_MODEL >/dev/null 2>&1 || ollama pull $QIJU_OLLAMA_MODEL"
  if errorlevel 1 echo 口语模型暂未就绪，常规设备指令仍可使用。
)
echo 登录账号 admin
echo 登录密码
docker compose exec -T app python -c "from backend.settings import secret; print(secret('QIJU_PASSWORD'))"
start "" "http://127.0.0.1:%QIJU_PORT%"
pause
