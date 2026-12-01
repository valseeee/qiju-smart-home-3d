#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")"
if [ "${1:-}" = "--demo" ]; then
    export QIJU_PASSWORD=admin
fi
if [ "${1:-}" = "--ai" ]; then
    export COMPOSE_PROFILES=ai
fi
if [ "${1:-}" = "--blank" ]; then
    export COMPOSE_PROJECT_NAME=qiju-blank QIJU_SEED=blank QIJU_PORT=8767
fi
docker compose up --build -d --wait
if [ "${1:-}" = "--ai" ]; then
    docker compose exec -T language sh -c 'ollama show "$QIJU_OLLAMA_MODEL" >/dev/null 2>&1 || ollama pull "$QIJU_OLLAMA_MODEL"' || echo '口语模型暂未就绪，常规设备指令仍可使用。'
fi
printf '\n栖居工作台  http://127.0.0.1:%s\n登录账号  admin\n登录密码  ' "${QIJU_PORT:-8765}"
docker compose exec -T app python -c "from backend.settings import secret; print(secret('QIJU_PASSWORD'))"
