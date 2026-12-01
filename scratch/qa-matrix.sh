#!/usr/bin/env bash
# Q1 auth-scope matrix runner.
# Usage: ADMIN=... MANAGER=... STAFF=... SELECTED=... ./qa-matrix.sh
# Tokens are NEVER written into this file or any report.
set -u
BASE="http://127.0.0.1:3400"
RAW="scratch/qa-raw"
mkdir -p "$RAW"

BUILD_ID="a84ef3e2-2b0c-43aa-a3f6-46a19db9496a"   # owner team 7c81f445 (outside all audit-user scopes)

declare -A EP
EP[work/export]="/api/work/export"
EP[buildings/list]="/api/buildings/list"
EP[buildings/list-by-id]="/api/buildings/list?buildingId=$BUILD_ID"
EP[guarantees/list]="/api/guarantees/list"
EP[guarantees/export]="/api/guarantees/export"
EP[po-tracking/detail]="/api/po-tracking/stock/detail?material=QA-SCOPE-TEST&unit=test"
EP[car-booking/bookings]="/api/car-booking/bookings?offset=0&pageSize=5"
EP[car-booking/dashboard]="/api/car-booking/dashboard?month=all&offset=0"
EP[car-booking/reports]="/api/car-booking/reports?format=csv"
EP[duct-rental/datasets]="/api/duct-rental/datasets"
EP[permission-out/datasets]="/api/permission-out/datasets"
EP[site-facility/datasets]="/api/site-facility/datasets"
EP[dashboard]="/api/dashboard"
EP[workspace/search]="/api/workspace/search?q=test"

say() { printf '%s\n' "$*"; }

snippet() {
  # first 200 chars of body, collapse whitespace
  local f="$1"
  [ -f "$f" ] || { echo "-"; return; }
  tr '\r\n' ' ' < "$f" | cut -c1-200
}

run_one() {
  local role="$1" token="$2" epname="$3" url="$4" method="${5:-GET}" body="${6:-}"
  local outf="$RAW/${role}-$(echo "$epname" | tr '/' '_').http"
  local code
  if [ "$method" = "GET" ]; then
    code=$(curl -s -o "$outf.body" -w '%{http_code}' --max-time 20 \
      -H "Cookie: pn_session=$token" "$BASE$url")
  else
    code=$(curl -s -o "$outf.body" -w '%{http_code}' --max-time 20 \
      -H "Cookie: pn_session=$token" -H "Content-Type: application/json" \
      -H "Origin: http://127.0.0.1:3400" -X POST -d "$body" "$BASE$url")
  fi
  printf '%s|%s|%s|%s\n' "$role" "$epname" "$code" "$(snippet "$outf.body")"
}

echo "ROLE|ENDPOINT|HTTP|BODY_SNIPPET"

for role in ADMIN MANAGER STAFF SELECTED; do
  case "$role" in
    ADMIN) token="$ADMIN" ;;
    MANAGER) token="$MANAGER" ;;
    STAFF) token="$STAFF" ;;
    SELECTED) token="$SELECTED" ;;
  esac
  for epname in "${!EP[@]}"; do
    run_one "$role" "$token" "$epname" "${EP[$epname]}"
  done
done

# --- IDOR phase ---
echo "---IDOR---"
# 1. car-booking: admin list -> take first booking id -> non-admin probes /bookings/<id>/logs
ADMIN_BODY="$RAW/admin-car-booking-bookings.http.body"
CB_ID=$(tr ',' '\n' < "$ADMIN_BODY" | grep -m1 '"id"' | sed 's/.*"id":"\([^"]*\)".*/\1/')
if [ -n "$CB_ID" ] && [ "$CB_ID" != "$ADMIN_BODY" ]; then
  for role in MANAGER STAFF SELECTED; do
    case "$role" in MANAGER) token="$MANAGER" ;; STAFF) token="$STAFF" ;; SELECTED) token="$SELECTED" ;; esac
    run_one "$role" "$token" "car-booking/logs-by-id[$CB_ID]" "/api/car-booking/bookings/$CB_ID/logs"
  done
  run_one "ADMIN" "$ADMIN" "car-booking/logs-by-id[$CB_ID]-admin" "/api/car-booking/bookings/$CB_ID/logs"
else
  echo "ADMIN|car-booking/logs-by-id|SKIP|no booking id in admin list"
fi

# 2. buildings: PATCH [id]/location invalid body -> admin 400 (validation, no mutation), others 403 (gate)
run_one "ADMIN" "$ADMIN" "buildings/location-patch[$BUILD_ID]-invalid-body" "/api/buildings/$BUILD_ID/location" "POST" '{"not":"valid"}'
for role in MANAGER STAFF SELECTED; do
  case "$role" in MANAGER) token="$MANAGER" ;; STAFF) token="$STAFF" ;; SELECTED) token="$SELECTED" ;; esac
  run_one "$role" "$token" "buildings/location-patch[$BUILD_ID]" "/api/buildings/$BUILD_ID/location" "POST" '{"latitude":13.75,"longitude":100.5,"accuracy":5,"source":"qa"}'
done

echo "---DONE---"
