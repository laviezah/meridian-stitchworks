#!/usr/bin/env bash
set -u
cd "/c/Users/moizjmj/Meridian Stitchworks" || exit 1
mkdir -p .tmp-g01-logs
: > .tmp-g01-summary.txt
for s in "$@"; do
  echo "=== $s ==="
  if npm run "$s" > ".tmp-g01-logs/$s.log" 2>&1; then
    echo "PASS $s" | tee -a .tmp-g01-summary.txt
  else
    echo "FAIL $s" | tee -a .tmp-g01-summary.txt
    tail -12 ".tmp-g01-logs/$s.log"
  fi
done
echo "=== summary ==="
cat .tmp-g01-summary.txt
