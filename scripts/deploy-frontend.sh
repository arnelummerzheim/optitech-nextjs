#!/usr/bin/env bash
# Deploy this app to Optimizely Frontend Hosting (Integration) with the opt CLI.
#
#   ./scripts/deploy-frontend.sh
#
# Needs in .env.local (gitignored), from the Frontend Hosting project's PaaS Portal → API page:
#   OPTI_FRONTEND_PROJECT_ID, OPTI_FRONTEND_CLIENT_KEY, OPTI_FRONTEND_CLIENT_SECRET
#
# Frontend Hosting builds the app itself (yarn install, yarn build, yarn start), so this ships
# source (see .zipignore). It injects OPTIMIZELY_GRAPH_* and OPTIMIZELY_CMS_URL for the linked CMS
# environment; set only custom variables such as OPTIMIZELY_CMS_PLATFORM=paas in its App Settings.
#
# The target is fixed to Integration. This script never deploys to Preproduction or Production.
set -euo pipefail

readonly TARGET="Integration"
readonly PREFIX="optitech"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
readonly ROOT

# Keep the DXP credentials out of the calling shell, whichever way this script exits.
trap 'unset OPTI_PROJECT_ID OPTI_CLIENT_KEY OPTI_CLIENT_SECRET OPTI_FRONTEND_PROJECT_ID OPTI_FRONTEND_CLIENT_KEY OPTI_FRONTEND_CLIENT_SECRET' EXIT

# Read only the three variables this script needs from .env.local (KEY=VALUE lines, no eval).
read_env() {
  local file="$1" name="$2" line value=""
  [[ -f "$file" ]] || return 0
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    [[ "$line" == "$name="* ]] || continue
    value="${line#*=}"
    value="${value#\"}"; value="${value%\"}"
    value="${value#\'}"; value="${value%\'}"
  done < "$file"
  printf '%s' "$value"
}

for name in OPTI_FRONTEND_PROJECT_ID OPTI_FRONTEND_CLIENT_KEY OPTI_FRONTEND_CLIENT_SECRET; do
  if [[ -z "${!name:-}" ]]; then
    printf -v "$name" '%s' "$(read_env "$ROOT/.env.local" "$name")"
  fi
  if [[ -z "${!name:-}" ]]; then
    echo "ERROR: $name is not set (add it to .env.local)." >&2
    exit 1
  fi
done

# opt dxp reads these names from the environment.
export OPTI_PROJECT_ID="$OPTI_FRONTEND_PROJECT_ID"
export OPTI_CLIENT_KEY="$OPTI_FRONTEND_CLIENT_KEY"
export OPTI_CLIENT_SECRET="$OPTI_FRONTEND_CLIENT_SECRET"

[[ -f "$ROOT/yarn.lock" ]] || { echo "ERROR: yarn.lock missing; Frontend Hosting needs it." >&2; exit 1; }

echo "Frontend Hosting deploy: project $OPTI_PROJECT_ID, target $TARGET, prefix $PREFIX"
opt dxp auth test

opt dxp ship "$ROOT" \
  --type=head \
  --target="$TARGET" \
  --prefix="$PREFIX" \
  --version="$(date -u +%Y%m%d%H%M%S)"
