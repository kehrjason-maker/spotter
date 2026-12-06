#!/usr/bin/env bash
# Lighthouse (mobile Standardprofil: simulierte Drosselung „Slow 4G“, 4× CPU) gegen den lokalen Produktions-Build.
# Voraussetzung: setup-user.spec.ts hat /tmp/perf-cookie.txt geschrieben. Ergebnis: Median aus 3 Läufen je Seite.
set -euo pipefail
OUT=${1:-/tmp/lh}
BASE=${BASE:-http://localhost:3000}
mkdir -p "$OUT"
COOKIE=$(cat /tmp/perf-cookie.txt)
HDR=$(node -e 'console.log(JSON.stringify({Cookie: process.argv[1]}))' "$COOKIE")
PAGES=${PAGES:-"/welcome /login /today /training /training/history /nutrition /progress /coach /profile"}
# THROTTLE=devtools: echte (angewandte) Drosselung statt Simulation – langsamer, aber näher an realen Geräten.
THROTTLE=${THROTTLE:-simulate}
for path in $PAGES; do
  name=$(echo "$path" | tr '/' '_')
  for i in 1 2 3; do
    extra=()
    case "$path" in /welcome|/login) ;; *) extra=(--extra-headers="$HDR") ;; esac
    npx --yes lighthouse "$BASE$path" --quiet --chrome-path=/usr/bin/google-chrome --chrome-flags="--headless=new --no-sandbox" \
      --only-categories=performance --throttling-method="$THROTTLE" --output=json --output-path="$OUT/${name}_$i.json" "${extra[@]}" >/dev/null 2>&1 || echo "fail $path $i"
  done
done
node scripts/perf/summarize.mjs "$OUT"
