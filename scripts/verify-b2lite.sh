#!/usr/bin/env bash
# 在真实终端运行（不要在 DSH 的沙箱工具里运行）：验证 B2-lite profile
set -u
cd "$(dirname "$0")/.."
CASE="${1:-}"
if [ -z "$CASE" ]; then echo "usage: scripts/verify-b2lite.sh <case>"; exit 2; fi
PROFILE="runtime/sandbox/$CASE.sb"
if [ ! -f "$PROFILE" ]; then node scripts/b2lite-profile.js --case "$CASE" >/dev/null; fi
echo "profile: $PROFILE"
sandbox-exec -f "$PROFILE" /usr/bin/true >/dev/null 2>&1
rc=$?
if [ $rc -eq 71 ]; then
  echo "ENVIRONMENT: sandbox_apply Operation not permitted；请在真实终端运行，不要在 DSH 沙箱工具里运行。"
  exit 2
fi
fail=0
check_deny() {
  local label="$1" path="$2"
  sandbox-exec -f "$PROFILE" /bin/cat "$path" >/dev/null 2>&1
  if [ $? -eq 0 ]; then echo "FAIL deny $label"; fail=1; else echo "PASS deny $label"; fi
}
check_allow() {
  local label="$1" path="$2"
  sandbox-exec -f "$PROFILE" /bin/cat "$path" >/dev/null 2>&1
  if [ $? -eq 0 ]; then echo "PASS allow $label"; else echo "FAIL allow $label"; fail=1; fi
}
check_deny ".env" ".env"
check_deny "runtime/secrets" "runtime/secrets"
OTHER=$(find vault -mindepth 1 -maxdepth 1 -type d ! -name "$CASE" ! -name ".*" | head -1)
if [ -n "$OTHER" ]; then check_deny "other case $OTHER" "$OTHER/research/macro.md"; fi
OWN=$(find "vault/$CASE" -type f -name "*.md" | head -1)
if [ -n "$OWN" ]; then check_allow "own case $OWN" "$OWN"; fi
echo "RESULT: $([ $fail -eq 0 ] && echo PASS || echo FAIL)"
exit $fail
