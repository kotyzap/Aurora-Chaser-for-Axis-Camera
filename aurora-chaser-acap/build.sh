#!/bin/sh
# Build the Aurora Chaser .eap with Docker.
#
#   sh build.sh            # both architectures
#   sh build.sh arm64      # ARTPEC-8/9  → aarch64
#   sh build.sh armhf      # ARTPEC-7    → armv7hf
#
# Docker is the only prerequisite — TypeScript is compiled inside the container,
# so there is nothing to npm-install on this machine.
#
# On macOS external / exFAT volumes the exec bit does not stick, so invoke this
# as `sh build.sh` rather than `./build.sh`.

set -e
cd "$(dirname "$0")"

IMAGE=aurora_chaser
VERSION=12.11.0
OS_VERSION=ubuntu24.04
TARGET="${1:-both}"

if ! docker info >/dev/null 2>&1; then
  echo "ERROR: Docker is not running. Start Docker Desktop and try again." >&2
  exit 1
fi

build_one() {
  ARCH="$1"; TAG="$2"
  echo
  echo "=============================================================="
  echo "  Building $ARCH  (tag: $IMAGE:$TAG)"
  echo "=============================================================="

  docker build \
    --build-arg ARCH="$ARCH" \
    --build-arg VERSION="$VERSION" \
    --build-arg OS_VERSION="$OS_VERSION" \
    --progress=plain \
    -t "$IMAGE:$TAG" .

  # Copy the artifact out of a throwaway container, and always remove it —
  # the original script leaked one stopped container per build.
  CID="$(docker create "$IMAGE:$TAG")"
  rm -rf "build-$TAG"
  docker cp "$CID:/opt/app/." "build-$TAG"
  docker rm -f "$CID" >/dev/null 2>&1 || true

  FOUND=""
  for f in "build-$TAG"/*.eap; do
    [ -e "$f" ] || continue
    cp "$f" .
    FOUND="$(basename "$f")"
    echo "  → $FOUND  ($(du -h "$f" | cut -f1))"
  done

  if [ -z "$FOUND" ]; then
    echo "ERROR: no .eap produced for $ARCH — scroll up for the acap-build output." >&2
    exit 1
  fi
}

case "$TARGET" in
  arm64)  build_one aarch64 arm64 ;;
  armhf)  build_one armv7hf armhf ;;
  both)   build_one aarch64 arm64; build_one armv7hf armhf ;;
  *) echo "Usage: sh build.sh [arm64|armhf|both]" >&2; exit 1 ;;
esac

echo
echo "Done. .eap files in $(pwd):"
ls -lh ./*.eap 2>/dev/null || echo "  (none)"
echo
echo "Install: camera UI → System → Apps → enable 'Allow unsigned apps' → Add app"
echo "         aarch64 = ARTPEC-8/9, armv7hf = ARTPEC-7"
echo "Settings UI afterwards: http://<camera>/local/aurora_chaser/"
