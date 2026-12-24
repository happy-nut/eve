#!/bin/sh
set -eu

skill="${1:?usage: walk.sh <verify skill dir> [features...]}"
shift
out="${VERIFY_OUT:-/work/.verify-out}"
mkdir -p "$out"

if [ -z "${ANTHROPIC_API_KEY:-}${CLAUDE_CODE_OAUTH_TOKEN:-}" ]; then
  echo "walk.sh: no ANTHROPIC_API_KEY or CLAUDE_CODE_OAUTH_TOKEN: the agent walk is not run, only the scripted drives" >&2
  case "${*:-diff}" in all|diff) set -- ;; esac
  status=0
  EVE_DRIVES_OUT="$out" node "$skill/drives/run.mjs" "$@" > "$out/drives.txt" 2>&1 || status=$?
  { printf 'The agent walk was not run (no token). Scripted drives only:\n\n```\n'; cat "$out/drives.txt"; printf '```\n'; } | tee "$out/report.md"
  exit "$status"
fi

prompt=$(sed -e "s#{{SKILL}}#$skill#g" -e "s#{{OUT}}#$out#g" -e "s#{{FEATURES}}#${*:-diff}#g" "$(dirname "$0")/walk-prompt.md")

exec xvfb-run -a -s "-screen 0 1600x1000x24" \
  claude -p "$prompt" --permission-mode bypassPermissions --output-format text > "$out/report.md"
