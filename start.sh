#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")"
if [ "${1:-}" = "--blank" ]; then
    export COMPOSE_PROJECT_NAME=qiju-blank QIJU_SEED=blank QIJU_PORT=8767
fi
docker compose up --build -d --wait
printf '\n栖居工作台  http://127.0.0.1:%s\n登录口令  ' "${QIJU_PORT:-8765}"
docker compose exec -T app python -c "from backend.settings import secret; print(secret('QIJU_PASSWORD'))"
