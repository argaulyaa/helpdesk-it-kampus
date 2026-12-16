#!/usr/bin/env bash
# Validasi Fase 1 + Jenkins Stage 2: kompilasi sintak + unit test Flask.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"

python3 -m py_compile "$ROOT/backend/app.py" "$ROOT/backend/db.py" "$ROOT/backend/test_app.py"

docker run --rm \
  -v "$ROOT/backend:/app" \
  -w /app \
  python:3.12-slim \
  sh -c 'pip install --no-cache-dir -r requirements.txt >/dev/null && python3 -m unittest discover -s . -p "test_*.py" -v'
