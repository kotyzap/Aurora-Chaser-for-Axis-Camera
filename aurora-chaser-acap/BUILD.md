# Building the .eap

**Docker is the only prerequisite.** TypeScript is compiled inside the container,
so there is nothing to `npm install` on your Mac.

```sh
cd "/Volumes/External SSD/Claude/Projects/Aurora Lights Chaser/aurora-chaser-acap"

sh build.sh arm64      # ARTPEC-8/9  → Aurora_Chaser_1_0_0_aarch64.eap
sh build.sh armhf      # ARTPEC-7    → Aurora_Chaser_1_0_0_armv7hf.eap
sh build.sh            # both
```

Use `sh build.sh`, not `./build.sh` — the exec bit does not survive on exFAT
external volumes.

First run pulls `axisecp/acap-native-sdk:12.11.0-aarch64-ubuntu24.04` (~2 GB) and
downloads two Node tarballs; expect 5–10 minutes. Later builds are cached and
take under a minute unless `app/src/` changed.

The `.eap` lands in the project root and in `build-arm64/`.

---

## What the build does

1. Pulls the ACAP Native SDK image for the target architecture.
2. Installs host Node 20 and fetches the ARM Node runtimes into `app/bin/`.
3. `npm install` + `npm run build` → `app/dist/` **inside the container**.
4. `npm prune --omit=dev` so TypeScript does not ride along in the package.
5. **`preflight.sh`** — asserts the manifest invariants (see below).
6. Strips the ARM binary for the target arch, patches `architecture` in the manifest.
7. `acap-build . -a dist -a bin` → the `.eap`, then asserts it is > 3 MB.

Steps 5 and 7 are guardrails, not ceremony. Both failure modes they catch —
a manifest that violates the schema, and a package that silently ends up nearly
empty — otherwise show up as a build that *appears* to succeed and an app that
installs but never runs.

---

## Preflight

Runs automatically. To check the package without Docker:

```sh
cd app && sh preflight.sh
```

It verifies:

| Check | Why it matters |
|---|---|
| launcher filename == `appName` | AXIS OS execs the file by that exact name; a mismatch installs fine and never starts |
| `appName` is letter-leading | a leading digit can trip `acap-build` and systemd unit naming |
| `settingPage` is a bare filename | the schema pattern `^[\w.-]+$` rejects `html/index.html` |
| no hyphen in any `reverseProxy.target` | the schema's target regex excludes `-` |
| all `reverseProxy` targets share one port | mixed ports means at least one CGI proxies to nothing |
| `bootstrap.ts` dev-fallback port matches the manifest | otherwise local dev 502s while the camera works (warning only) |
| `Makefile` present | `acap-build` always runs `make` |
| `LICENSE` non-empty | packaging fails on an empty one |

All eight checks were verified against deliberately broken manifests — each one
fails as intended rather than passing quietly.

---

## Install

Camera UI → **System → Apps** → enable **Allow unsigned apps** → **Add app** →
upload the `.eap` matching the chip.

The manifest carries your existing Storm Chaser `vendorId` (`19f191bb41`), so it
is ready for the signing portal if you would rather install signed.

**Expected app log on first start:**

```
=== Aurora Chaser ACAP v1.0.0 ===
HTTP_PORT=<assigned by AXIS OS>
PERSISTENT_DATA_PATH=/var/app/aurora_chaser/
HTTP server listening on 127.0.0.1:<port>
Scan loop started
```

Then, within one scan interval, either an OVATION line or a gate report:

```
[DEBUG] OVATION: 65160 cells in 812ms, valid 2026-08-15T23:54:00.000Z
[INFO]  Aurora: green 71% bearing=352.0° elev=18.4° dist=310km score=0.612 preset=2
```

or, in daylight:

```
[DEBUG] Darkness gate closed (sun 12.4°)
```

Settings UI: `http://<camera>/local/aurora_chaser/`

---

## If something fails

| Symptom | Cause |
|---|---|
| `Architecture mismatch` | sourcing `environment-setup*` clobbered `ARCH` — the Dockerfile already captures `TARGET_ARCH` first, so this should not recur |
| `No schema matching schema version` | the SDK version does not ship manifest schema 2.0 — drop `VERSION` in `build.sh` to the SDK you have, or move the manifest to 1.7.4 (and remove `compatibleOsVersions` / `vendorId`) |
| `.eap` is ~1 KB | `acap-build` was passed an auto-included folder; the size assertion now fails the build instead |
| `permission denied` | run `sh build.sh`, not `./build.sh` |
| Settings UI 404 | `settingPage` must be the bare filename `index.html` |
| CGIs 502 | the app is not binding `HTTP_PORT`; check the app log for the listen line |
| App installs but never starts | launcher filename ≠ `appName`, or the bundled Node does not match the chip |

To inspect a built package:

```sh
tar tzf Aurora_Chaser_1_0_0_aarch64.eap | head -30
```

You should see `manifest.json`, `aurora_chaser`, `dist/`, `bin/node-arm64`,
`html/` — and a total around 30 MB, dominated by the Node binary.

---

## After changing source

Just rebuild. `app/dist/` is regenerated in the container every time and
`.dockerignore` excludes any host copy, so a stale `.js` from a deleted source
file cannot survive into the package.

Bump `version` in **both** `app/manifest.json` and `app/package.json` before
building a release — AXIS OS uses the manifest version to decide whether an
upload is an upgrade.
