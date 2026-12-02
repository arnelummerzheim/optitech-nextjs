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

if [[ -n "$(git -C "$ROOT" status --porcelain)" ]]; then
  echo "ERROR: uncommitted changes. The package is built from committed (tracked) files; commit first." >&2
  exit 1
fi

echo "Frontend Hosting deploy: project $OPTI_PROJECT_ID, target $TARGET, prefix $PREFIX"
opt dxp auth test >/dev/null

version="$(date -u +%Y%m%d%H%M%S)"
package="${PREFIX}.head.app.${version}.zip"
work="$(mktemp -d)"
trap 'rm -rf "$work"; unset OPTI_PROJECT_ID OPTI_CLIENT_KEY OPTI_CLIENT_SECRET OPTI_FRONTEND_PROJECT_ID OPTI_FRONTEND_CLIENT_KEY OPTI_FRONTEND_CLIENT_SECRET' EXIT

# Stage the tracked files (never .env*, node_modules or .next), minus local tooling listed in .zipignore,
# and zip them with the classic zip tool. Packages from `opt dxp ship` (Zip 4.5 with data descriptors)
# failed DXP's container build for the CMS; the working paas2 head packages were built like this.
mkdir -p "$work/src"
git -C "$ROOT" ls-files -z \
  | grep -zvE '^(\.claude|\.agents|\.codegraph|\.impeccable|\.vscode)/|^\.mcp\.json$|^\.env' \
  | rsync -a --from0 --files-from=- "$ROOT/" "$work/src/"
(cd "$work/src" && zip -r -q "../$package" ./)
echo "Created $package ($(du -h "$work/$package" | cut -f1))"

opt dxp package upload "$work/$package" >/dev/null
echo "Uploaded $package. Deploying to $TARGET..."
result="$(opt dxp deployment start --target="$TARGET" --packages="$package" --watch)"
read -r deploymentId status < <(printf '%s' "$result" | python3 -I -c '
import json, sys
text = sys.stdin.read()
data = json.loads(text[text.find("{"):])
print(data.get("id", ""), data.get("status", ""))')
echo "Deployment $deploymentId: $status"

if [[ "$status" == "AwaitingVerification" ]]; then
  opt dxp deployment complete "$deploymentId" --watch >/dev/null
  echo "Deployment $deploymentId completed."
elif [[ "$status" != "Succeeded" ]]; then
  echo "ERROR: deployment $deploymentId ended as '$status'. See: opt dxp deployment logs $deploymentId" >&2
  exit 1
fi
