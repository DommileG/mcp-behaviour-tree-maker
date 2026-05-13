#!/usr/bin/env zsh
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
API_DIR="$ROOT_DIR/apps/api"
WEB_DIR="$ROOT_DIR/apps/web-editor"

export PYTHONPATH="$ROOT_DIR${PYTHONPATH:+:$PYTHONPATH}"

if [ ! -d "$API_DIR/.venv" ]; then
  python3 -m venv "$API_DIR/.venv"
fi

"$API_DIR/.venv/bin/python" -m pip install --upgrade pip
"$API_DIR/.venv/bin/python" -m pip install -e "$API_DIR"

if [ ! -d "$WEB_DIR/node_modules" ]; then
  npm --prefix "$WEB_DIR" install
fi

echo "API: http://127.0.0.1:8787"
echo "WEB: http://127.0.0.1:5173"

"$API_DIR/.venv/bin/python" -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8787 --app-dir "$API_DIR" &
API_PID=$!

npm --prefix "$WEB_DIR" run dev -- --host 127.0.0.1 --port 5173 &
WEB_PID=$!

cleanup() {
  kill "$API_PID" "$WEB_PID" 2>/dev/null || true
}

trap cleanup EXIT INT TERM

while kill -0 "$API_PID" 2>/dev/null && kill -0 "$WEB_PID" 2>/dev/null; do
  sleep 1
done

wait "$API_PID" 2>/dev/null || true
wait "$WEB_PID" 2>/dev/null || true
