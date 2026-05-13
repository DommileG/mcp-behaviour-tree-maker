#!/usr/bin/env zsh
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
MCP_DIR="$ROOT_DIR/apps/mcp-state-graph"
VENV_DIR="$MCP_DIR/.venv"
STAMP="$VENV_DIR/.installed"
RUNTIME_DIR="$ROOT_DIR/.mcp-runtime"
APP_PID=""
APP_OWNED="0"

if [ ! -d "$VENV_DIR" ]; then
  python3 -m venv "$VENV_DIR"
fi

if [ ! -f "$STAMP" ] || [ "$MCP_DIR/pyproject.toml" -nt "$STAMP" ]; then
  "$VENV_DIR/bin/python" -m pip install --upgrade pip >/dev/null
  "$VENV_DIR/bin/python" -m pip install -e "$MCP_DIR" >/dev/null
  touch "$STAMP"
fi

export AI_STATE_WORKSPACE="$ROOT_DIR"
export AI_STATE_PROJECTS_DIR="${AI_STATE_PROJECTS_DIR:-$ROOT_DIR/projects}"
export UNITY_PROJECT_PATH="${UNITY_PROJECT_PATH:-$ROOT_DIR/unity}"
export PYTHONPATH="$ROOT_DIR${PYTHONPATH:+:$PYTHONPATH}"

port_is_open() {
  lsof -ti "tcp:$1" >/dev/null 2>&1
}

start_sidecar_app() {
  if [ "${AI_STATE_AUTO_START_APP:-0}" != "1" ]; then
    return
  fi

  mkdir -p "$RUNTIME_DIR"

  if port_is_open 5173 || port_is_open 8787; then
    return
  fi

  "$ROOT_DIR/run-dev.sh" > "$RUNTIME_DIR/app.log" 2>&1 &
  APP_PID="$!"
  APP_OWNED="1"
}

cleanup() {
  if [ "$APP_OWNED" = "1" ] && [ -n "$APP_PID" ]; then
    kill "$APP_PID" 2>/dev/null || true
    wait "$APP_PID" 2>/dev/null || true
  fi
}

trap cleanup EXIT INT TERM

start_sidecar_app
"$VENV_DIR/bin/python" -m app.server
