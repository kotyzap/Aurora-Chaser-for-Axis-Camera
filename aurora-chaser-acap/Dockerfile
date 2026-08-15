# Aurora Chaser — standalone ACAP build (ACAP Native SDK).
#
# Manifest schema 2.0 + compatibleOsVersions → AXIS OS >= 12.10, matching the
# shipped Storm Chaser build. (The axis-fw12-acap skill recommends 1.7.4; that
# guidance is about the 12.x SDK rejecting the ACAP-3-era 1.3.0 schema. 2.0 is
# also shipped by the 12.x SDK and is what Storm Chaser was built and signed
# with, so it stays.)
#
# One architecture per build:
#   docker build --build-arg ARCH=aarch64 --build-arg VERSION=12.11.0 -t aurora_chaser:arm64 .
#   docker cp $(docker create aurora_chaser:arm64):/opt/app/. ./build-arm64
#
# Prefer `sh build.sh`, which does both steps and cleans up the temp container.
#
# NOTE ON STYLE: there are deliberately no `#` comment lines inside any RUN
# continuation below. Docker does strip them, but if it ever did not, the `#`
# would comment out the remainder of the joined line — turning every preflight
# assertion into a silent no-op. Explanations live above each RUN instead.

ARG ARCH=aarch64
ARG VERSION=12.11.0
ARG OS_VERSION=ubuntu24.04
FROM --platform=linux/amd64 axisecp/acap-native-sdk:${VERSION}-${ARCH}-${OS_VERSION} AS builder

ARG ARCH
WORKDIR /opt/app

COPY app/ /opt/app/

# ---------------------------------------------------------------------------
# Toolchain.
#
# Host Node runs tsc; the ARM tarballs supply the runtime bundled into the .eap,
# because AXIS OS ships no Node of its own. Node 20 needs glibc >= 2.28, which
# AXIS OS 11/12 satisfies.
# ---------------------------------------------------------------------------
ARG NODE_VERSION=20.11.0
RUN echo 'Acquire::Check-Valid-Until "false";' > /etc/apt/apt.conf.d/99no-check-valid-until && \
    echo 'APT::Get::AllowUnauthenticated "true";' >> /etc/apt/apt.conf.d/99no-check-valid-until && \
    apt-get -o Acquire::AllowInsecureRepositories=true update && \
    apt-get install -y --allow-unauthenticated curl wget xz-utils jq && \
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash - && \
    apt-get install -y nodejs && \
    mkdir -p bin && \
    wget -q https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-arm64.tar.xz && \
    tar -xf node-v${NODE_VERSION}-linux-arm64.tar.xz && \
    cp node-v${NODE_VERSION}-linux-arm64/bin/node bin/node-arm64 && \
    wget -q https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-armv7l.tar.xz && \
    tar -xf node-v${NODE_VERSION}-linux-armv7l.tar.xz && \
    cp node-v${NODE_VERSION}-linux-armv7l/bin/node bin/node-armhf && \
    rm -rf node-v${NODE_VERSION}-linux-*

# ---------------------------------------------------------------------------
# Compile TypeScript IN THE CONTAINER.
#
# Storm Chaser expected dist/ to be compiled on the host first, which quietly
# made `docker build` depend on someone having run npm locally — and shipped a
# stale dist/ whenever they forgot. Building here means Docker is the only
# prerequisite, and dist/ can never lag behind src/. `.dockerignore` excludes
# any host dist/ so a leftover .js from a deleted source cannot survive.
# ---------------------------------------------------------------------------
RUN rm -rf dist && \
    npm install --no-audit --no-fund && \
    npm run build && \
    echo "=== compiled dist/ ===" && \
    ls -1 dist/ && \
    test -f dist/bootstrap.js

# Drop dev-only packages so typescript (~25 MB) does not ride along in the .eap.
# This app has no runtime dependencies — pure Node stdlib — so node_modules
# normally ends up empty, which the packaging step below handles.
RUN npm prune --omit=dev || true

# ---------------------------------------------------------------------------
# Preflight.
#
# Each assertion maps to a documented ACAP failure that otherwise surfaces late,
# buried in acap-build output, with a message that does not name the real cause:
#
#   * launcher filename must equal appName   — AXIS OS execs it by that name
#   * settingPage must be a bare filename    — schema pattern ^[\w.-]+$ rejects /
#   * reverseProxy target must have no "-"   — schema's target regex excludes it
#   * all reverseProxy targets share a port  — mixed ports means a dead CGI
#   * Makefile must exist                    — acap-build always runs make
#   * LICENSE must be non-empty              — packaging fails on an empty one
# ---------------------------------------------------------------------------
RUN sh preflight.sh

# ---------------------------------------------------------------------------
# Architecture handling.
#
# GOTCHA: sourcing environment-setup* exports its OWN ARCH (Yocto naming, e.g.
# "arm64"), clobbering the build arg in the same shell. Capture TARGET_ARCH
# BEFORE sourcing and key everything off that — otherwise the wrong value flows
# into manifest patching and stripping, and acap-build reports the confusing
# "Architecture mismatch".
# ---------------------------------------------------------------------------
RUN TARGET_ARCH="$ARCH" && \
    . /opt/axis/acapsdk/environment-setup* && \
    echo "Build TARGET_ARCH=[$TARGET_ARCH]" && \
    case "$TARGET_ARCH" in \
      aarch64) rm -f bin/node-armhf; ${STRIP} bin/node-arm64 2>/dev/null || true ;; \
      armv7hf) rm -f bin/node-arm64; ${STRIP} bin/node-armhf 2>/dev/null || true ;; \
      *) echo "Unknown TARGET_ARCH=[$TARGET_ARCH]" >&2; exit 1 ;; \
    esac && \
    sed -i "s/\"architecture\": \"[^\"]*\"/\"architecture\": \"$TARGET_ARCH\"/" manifest.json && \
    chmod +x "$(jq -r '.acapPackageConf.setup.appName' manifest.json)" && \
    echo "=== active manifest.json ===" && \
    cat manifest.json

# ---------------------------------------------------------------------------
# Package.
#
# GOTCHA: html/ (and lib/) are auto-included by acap-build. Passing `-a html`
# duplicates them and can short-circuit packaging, producing a ~1 KB .eap that
# installs but does nothing. Add only what acap-build will not pick up itself.
#
# node_modules is added only when it holds something real: after the prune this
# app has no runtime deps, and passing -a for an empty or missing directory is a
# needless way to fail the build.
#
# The size assertion at the end is the cheap guard against exactly that silent
# packaging failure — a correct package carries the ~80 MB ARM Node binary.
# ---------------------------------------------------------------------------
RUN . /opt/axis/acapsdk/environment-setup* && \
    EXTRA="" && \
    if [ -d node_modules ] && [ -n "$(ls -A node_modules 2>/dev/null | grep -v '^\.package-lock\.json$')" ]; then \
      EXTRA="-a node_modules"; \
      echo "including node_modules"; \
    else \
      echo "node_modules empty - omitted (app has no runtime dependencies)"; \
    fi && \
    grep architecture manifest.json && \
    acap-build . -a dist -a bin $EXTRA && \
    EAP="$(ls -1 ./*.eap | head -n1)" && \
    echo "=== built .eap ===" && \
    ls -la "$EAP" && \
    SIZE="$(stat -c%s "$EAP")" && \
    echo "eap size: $SIZE bytes" && \
    if [ "$SIZE" -lt 3000000 ]; then \
      echo "FATAL: .eap is only $SIZE bytes - packaging dropped content" >&2; \
      exit 1; \
    fi && \
    echo "=== contents ===" && \
    tar tzf "$EAP" 2>/dev/null | sed -n '1,40p'
