#!/usr/bin/env bash
# SPDX-License-Identifier: Elastic-2.0
# Copyright (c) 2026 Jannik Aßfalg (repeat98)
set -euo pipefail
# The hash a toolchain image carries as its label. CI passes hashFiles('sdk/build/Dockerfile'): the SHA-256 of the file's SHA-256.
dockerfile_hash() {
  node -e '
const { createHash } = require("node:crypto"), sha256 = bytes => createHash("sha256").update(bytes)
console.log(sha256(sha256(require("node:fs").readFileSync(process.argv[1] + "/sdk/build/Dockerfile")).digest()).digest("hex"))' "$1"
}
# For a local docker build: --build-arg DOCKERFILE_HASH="$(bash scripts/build-modules-isolated.sh --dockerfile-hash)"
if [ "$#" -eq 1 ] && [ "$1" = --dockerfile-hash ]; then dockerfile_hash "$(dirname "$0")/.."; exit; fi
# Supply a clean checkout root, NEW output directory and locally built image ID.
[ "$#" -eq 3 ] || { echo 'usage: build-modules-isolated.sh clean-checkout new-output image-id' >&2; exit 2; }
source_dir=$(cd "$1" && pwd -P)
output_dir=$2
image_id=$3
# Collect every precondition problem and stop once with all of them, not one per run.
problems=
problem() { problems+="- $1"$'\n'; }
[[ "$image_id" =~ ^sha256:[a-f0-9]{64}$ ]] || problem "Use the immutable Docker image ID, not a mutable tag: docker image inspect $image_id --format '{{.Id}}'."
[ ! -e "$output_dir" ] || problem "Output already exists: name a new folder instead of $output_dir."
source_commit=$(git -C "$source_dir" rev-parse HEAD)
[ -z "$(git -C "$source_dir" status --porcelain --untracked-files=all)" ] || problem "The release checkout must be clean: commit or remove what git -C $source_dir status lists."
# The build's own stale-version check (build-module-packages.py) runs only inside Docker; ask the host first.
stale=$(node -e '
const { readFileSync } = require("node:fs"), [root] = process.argv.slice(1), json = path => JSON.parse(readFileSync(root + "/" + path, "utf8"))
try {
  for (const { id, version } of json("sdk/catalog.json").modules) {
    let manifest = "nothing readable"
    try { manifest = json("sdk/octatrack/modules/" + id + "/octamod.module.json").version } catch {}
    if (manifest !== version) console.log("Stale catalog module version: sdk/catalog.json pins " + id + " " + version + " but its manifest says " + manifest + "; set the same version in both, then npm run modules:generate.")
  }
} catch (error) { console.log("sdk/catalog.json could not be read: " + error.message) }' "$source_dir") || stale='The catalog versions need Node 24 (.nvmrc) on PATH to be checked before the build.'
while IFS= read -r line; do [ -z "$line" ] || problem "$line"; done <<< "$stale"
if ! command -v docker > /dev/null; then
  problem 'Docker is not installed. On a Mac, run brew install --cask docker-desktop in your own Terminal (it asks for your password), then open Docker once.'
elif ! docker info > /dev/null 2>&1; then
  problem 'Docker is installed but not running: open Docker (or colima start) and run this again.'
else
  # An image from another Dockerfile is another toolchain: its packages need not match CI's. The label names the one it was built from.
  expected=$(dockerfile_hash "$source_dir" 2> /dev/null || true)
  labelled=$(docker image inspect "$image_id" --format '{{index .Config.Labels "app.modwerk.dockerfile-hash"}}' 2> /dev/null || true)
  if [ -n "$expected" ] && [ "$labelled" != "$expected" ]; then
    problem "The image does not match this checkout's sdk/build/Dockerfile (its label: ${labelled:-none}): in the checkout, run docker build --build-arg DOCKERFILE_HASH=$expected --file sdk/build/Dockerfile --tag modwerk-source-tools . and pass its new ID. Docker reuses the layers that did not change."
  fi
fi
[ -z "$problems" ] || { printf 'The isolated build cannot start:\n%s' "$problems" >&2; exit 2; }
mkdir -p "$output_dir"
output_dir=$(cd "$output_dir" && pwd -P)
# Stage beside the output: Docker can mount that folder, while macOS mktemp -d picks /var/folders, which Colima does not share.
staging_dir=$(mktemp -d "$(dirname "$output_dir")/.modwerk-source.XXXXXX")
trap 'rm -rf "$staging_dir"' EXIT
# Mount ONLY tracked source. A developer checkout may contain ignored firmware,
# credentials and outputs, which must never be visible to the container.
git -C "$source_dir" archive "$source_commit" | tar -x -C "$staging_dir"
# The Octatrack's modules live in sdk/octatrack/modules; octabam's tools look for them beside tools/ (scripts/mirror-octatrack-modules.mjs).
# The archive carries no mirror, so the staged tree gets its copy here.
cp -R "$staging_dir/sdk/octatrack/modules" "$staging_dir/sdk/octabam/modules"
# Copy only this commit object and its exact source tree, not repository history.
git -C "$staging_dir" init -q
git -C "$source_dir" cat-file commit "$source_commit" | git -C "$staging_dir" hash-object -t commit -w --stdin > /dev/null
git -C "$source_dir" rev-parse "$source_commit^{tree}" | git -C "$source_dir" pack-objects --revs --stdout | git -C "$staging_dir" unpack-objects -q
git -C "$staging_dir" update-ref HEAD "$source_commit"
git -C "$staging_dir" read-tree "$source_commit"
# The container's user does not own the staged copy on every host (Docker Desktop on Windows), and git then refuses it as
# dubious: safe.directory names /source alone, given by environment because HOME is a fresh /tmp.
docker run --rm --network none --cap-drop ALL --security-opt no-new-privileges --read-only --user "$(id -u):$(id -g)" --cpus 2 --memory 4g --pids-limit 128 --tmpfs /tmp:rw,nosuid,nodev,size=256m --env HOME=/tmp --env GIT_CONFIG_COUNT=1 --env GIT_CONFIG_KEY_0=safe.directory --env GIT_CONFIG_VALUE_0=/source --mount "type=bind,source=$staging_dir,target=/source,readonly" --mount "type=bind,source=$output_dir,target=/output" "$image_id" python3 -B scripts/build-module-packages.py --vendor /opt/toolchain/vendor --output /output/packages --source-commit "$source_commit" || {
  status=$?
  # Docker Desktop on macOS can refuse a bind source under /private/tmp ("bind source path does not exist").
  case "$output_dir" in /private/*) echo "Docker may not share $(dirname "$output_dir"): choose an output folder under \$HOME." >&2;; esac
  exit "$status"
}
