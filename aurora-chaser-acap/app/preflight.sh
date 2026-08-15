#!/bin/sh
# Preflight checks for the Aurora Chaser ACAP package.
#
# Run from the package root (the directory holding manifest.json). Every check
# here maps to a real ACAP failure that otherwise surfaces late, buried in
# acap-build output, with a message that does not name the actual cause.
#
# Invoked automatically by the Dockerfile. Also runnable on its own:
#     cd app && sh preflight.sh
#
# Requires: jq

set -e

cd "$(dirname "$0")"

FAIL=0
err() { echo "  ✗ FATAL: $*" >&2; FAIL=1; }
ok()  { echo "  ✓ $*"; }

echo "=== Aurora Chaser ACAP preflight ==="

if ! command -v jq >/dev/null 2>&1; then
  echo "  ! jq not found — skipping manifest checks" >&2
  exit 0
fi

if [ ! -f manifest.json ]; then
  echo "  ✗ FATAL: manifest.json not found in $(pwd)" >&2
  exit 1
fi

if ! jq empty manifest.json 2>/dev/null; then
  echo "  ✗ FATAL: manifest.json is not valid JSON" >&2
  exit 1
fi

APP_NAME="$(jq -r '.acapPackageConf.setup.appName // empty' manifest.json)"
VERSION="$(jq -r '.acapPackageConf.setup.version // empty' manifest.json)"
SCHEMA="$(jq -r '.schemaVersion // empty' manifest.json)"
SETTING_PAGE="$(jq -r '.acapPackageConf.configuration.settingPage // empty' manifest.json)"

echo "  appName=[$APP_NAME] version=[$VERSION] schemaVersion=[$SCHEMA]"

# --- appName -----------------------------------------------------------------
if [ -z "$APP_NAME" ]; then
  err "appName is missing"
else
  # A leading digit can trip acap-build and systemd unit naming. Put the brand
  # in friendlyName instead, which is free-form.
  case "$APP_NAME" in
    [0-9]*) err "appName '$APP_NAME' starts with a digit — use a letter-leading name" ;;
    *) ok "appName is letter-leading" ;;
  esac

  # AXIS OS launches the file named exactly appName. A mismatch installs fine
  # and then never starts, with nothing useful in the app log.
  if [ -f "$APP_NAME" ]; then
    ok "launcher ./$APP_NAME present"
  else
    err "launcher './$APP_NAME' not found — the launcher filename must equal appName"
    echo "      files here: $(ls | tr '\n' ' ')" >&2
  fi
fi

# --- settingPage -------------------------------------------------------------
if [ -n "$SETTING_PAGE" ]; then
  # The schema pattern ^[\w.-]+$ rejects a slash, so 'html/index.html' fails.
  case "$SETTING_PAGE" in
    */*) err "settingPage must be a bare filename, got '$SETTING_PAGE'" ;;
    *)   ok "settingPage '$SETTING_PAGE' is a bare filename" ;;
  esac
  if [ -f "html/$SETTING_PAGE" ]; then
    ok "html/$SETTING_PAGE exists"
  else
    err "html/$SETTING_PAGE is missing"
  fi
fi

# --- reverseProxy ------------------------------------------------------------
RP_COUNT="$(jq -r '[.acapPackageConf.configuration.reverseProxy[]?] | length' manifest.json)"
if [ "$RP_COUNT" -gt 0 ]; then
  ok "$RP_COUNT reverseProxy entries"

  # The schema's target regex excludes '-'; apiPath allows it, but the two must
  # correspond, so avoid hyphens in CGI names entirely.
  BAD="$(jq -r '[.acapPackageConf.configuration.reverseProxy[]?.target | select(test("-"))] | join(" ")' manifest.json)"
  if [ -n "$BAD" ]; then
    err "reverseProxy target contains a hyphen (schema rejects it): $BAD"
  else
    ok "no hyphens in reverseProxy targets"
  fi

  # Mixed ports means at least one CGI proxies to nothing.
  PORTS="$(jq -r '[.acapPackageConf.configuration.reverseProxy[]?.target | capture("localhost:(?<p>[0-9]+)").p] | unique | join(",")' manifest.json)"
  case "$PORTS" in
    *,*) err "reverseProxy targets disagree on port ($PORTS)" ;;
    "")  err "could not parse a localhost port from reverseProxy targets" ;;
    *)   ok "all reverseProxy targets use port $PORTS"

         # The app must actually bind that port. bootstrap.ts reads HTTP_PORT
         # (AXIS OS assigns it) and falls back to this literal for local dev —
         # if the fallback and the manifest disagree, local dev silently 502s.
         if [ -f src/bootstrap.ts ]; then
           if grep -q "HTTP_PORT ?? $PORTS" src/bootstrap.ts; then
             ok "bootstrap.ts dev fallback port matches ($PORTS)"
           else
             echo "  ! warn: src/bootstrap.ts dev-fallback port does not match manifest ($PORTS)" >&2
           fi
         fi
         ;;
  esac
fi

# --- packaging prerequisites -------------------------------------------------
# acap-build always runs make, even when there is nothing to compile.
if [ -f Makefile ]; then ok "Makefile present"; else err "Makefile missing (acap-build always runs make)"; fi
# An empty LICENSE fails packaging.
if [ -s LICENSE ]; then ok "LICENSE present and non-empty"; else err "LICENSE missing or empty"; fi
if [ -f package.json ]; then ok "package.json present"; else err "package.json missing"; fi
if [ -d html ]; then ok "html/ present (auto-included by acap-build)"; else err "html/ missing"; fi
if [ -d src ]; then ok "src/ present"; else err "src/ missing"; fi

echo
if [ "$FAIL" -ne 0 ]; then
  echo "preflight FAILED" >&2
  exit 1
fi
echo "preflight OK"
