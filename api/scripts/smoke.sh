#!/usr/bin/env bash
# Smoke test for both endpoints (Milestone checkpoint: Arabic, English and mixed clip + bad request).
#
# Usage (from api/):
#   bash scripts/smoke.sh http://localhost:3000 clips/ar.m4a clips/en.m4a clips/mixed.m4a
#   bash scripts/smoke.sh https://<our-deployment>.vercel.app clips/ar.m4a clips/en.m4a clips/mixed.m4a
#
# Clips are .m4a recordings (gitignored: they're personal data). Record them on your phone, or reuse
# the benchmark clips from the transcribeModelTest branch.
set -uo pipefail
BASE="${1:-http://localhost:3000}"; BASE="${BASE%/}"
AR="${2:-}"; EN="${3:-}"; MIX="${4:-}"
NOW="$(date +%Y-%m-%dT%H:%M:%S%:z)"

b64() { base64 < "$1" | tr -d '\n'; }   # works on Linux, macOS and Git Bash

call() { # $1 path, $2 json file
  curl -sS -X POST "$BASE$1" -H 'Content-Type: application/json' --data-binary @"$2" -w '\n  → HTTP %{http_code}, %{time_total}s\n'
}

transcribe() { # $1 file, $2 language
  local f="$1" lang="$2" tmp; tmp="$(mktemp)"
  printf '{"audioBase64":"%s","mimeType":"audio/m4a","language":"%s"}' "$(b64 "$f")" "$lang" > "$tmp"
  echo "== transcribe $f ($lang)"; call /api/v1/transcribe "$tmp"; rm -f "$tmp"
}

categorize() { # $1 text
  local tmp; tmp="$(mktemp)"
  cat > "$tmp" <<EOF
{"text":"$1","categories":["University","Personal","Work","Ideas","Errands","Family"],"corrections":[{"text":"اشتري هدية عيد ميلاد ماما","category":"Family"}],"now":"$NOW"}
EOF
  echo "== categorize: $1"; call /api/v1/categorize "$tmp"; rm -f "$tmp"
}

[ -n "$AR" ]  && transcribe "$AR" ar
[ -n "$EN" ]  && transcribe "$EN" en
[ -n "$MIX" ] && transcribe "$MIX" ar

categorize "عندي meeting مع التيم بكرة الساعة 10 ولازم اراجع ال lecture notes قبلها"
categorize "لازم انزل اشتري عيش ولبن من السوبر ماركت بالليل"
categorize "Remind me to submit the HCI assignment on Thursday at 9pm"
categorize "فكرة: app بيفكرك تشرب مية كل ساعة"

echo "== bad requests (expect 400 with {error:{code,message}})"
tmp="$(mktemp)"
echo '{"audioBase64":"","mimeType":"audio/m4a","language":"ar"}' > "$tmp"; call /api/v1/transcribe "$tmp"
echo '{"audioBase64":"AAAA","mimeType":"audio/wav","language":"fr"}' > "$tmp"; call /api/v1/transcribe "$tmp"
echo '{"text":"","categories":[],"corrections":[],"now":"x"}' > "$tmp"; call /api/v1/categorize "$tmp"
rm -f "$tmp"
echo "== wrong method (expect 405)"
curl -sS "$BASE/api/v1/categorize" -w '\n  → HTTP %{http_code}\n'
