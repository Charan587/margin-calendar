#!/usr/bin/env bash
# Margin — one command to start.
set -e
cd "$(dirname "$0")"
[ -d .venv ] || python3 -m venv .venv
./.venv/bin/pip install -q -r requirements.txt
[ -f .env ] && set -a && . ./.env && set +a
exec ./.venv/bin/uvicorn main:app --port "${PORT:-5173}" --reload
