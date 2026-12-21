#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
exec "$REPO_ROOT/node_modules/.bin/tsx" "$REPO_ROOT/apps/android/scripts/android-harness.ts" "$@"
