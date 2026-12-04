#!/usr/bin/env bash
set -euo pipefail

VERSION="$1"
NAME="aggregate-repository-search"
DELIVERY_DIR="dist"

npm version "$VERSION" --no-git-tag-version --allow-same-version
for f in manifest.chrome.json manifest.firefox.json; do
  jq --arg v "$VERSION" '.version = $v' "$f" > "$f.tmp" && mv "$f.tmp" "$f"
done

pnpm run build
mkdir -p "$DELIVERY_DIR"

# Firefox: signed .xpi through AMO when credentials are available
pnpm run prebuild:firefox
zip -r "$DELIVERY_DIR/$NAME-$VERSION-firefox.zip" \
  manifest.json bundles/* icons/* out/* -x "*.git*" -x "$DELIVERY_DIR/*"

if [ -n "${AMO_JWT_ISSUER:-}" ] && [ -n "${AMO_JWT_SECRET:-}" ]; then
  SRC_DIR="$(mktemp -d)"
  cp -R manifest.json bundles icons out "$SRC_DIR"/
  pnpm exec web-ext sign \
    --source-dir "$SRC_DIR" \
    --artifacts-dir "$DELIVERY_DIR/.firefox-signed" \
    --channel unlisted \
    --api-key "$AMO_JWT_ISSUER" --api-secret "$AMO_JWT_SECRET"
  cp "$DELIVERY_DIR"/.firefox-signed/*.xpi "$DELIVERY_DIR/$NAME-$VERSION-firefox.xpi"
  rm -rf "$SRC_DIR" "$DELIVERY_DIR/.firefox-signed"
else
  echo "AMO credentials missing: publishing an unsigned .xpi"
  cp "$DELIVERY_DIR/$NAME-$VERSION-firefox.zip" "$DELIVERY_DIR/$NAME-$VERSION-firefox.xpi"
fi

# Chrome: zip, plus a signed .crx when a private key is available
pnpm run prebuild:chrome
zip -r "$DELIVERY_DIR/$NAME-$VERSION-chrome.zip" \
  manifest.json bundles/* icons/* out/* -x "*.git*" -x "$DELIVERY_DIR/*"

if [ -n "${CRX_PRIVATE_KEY:-}" ]; then
  KEY_FILE="$(mktemp)"
  printf '%s\n' "$CRX_PRIVATE_KEY" > "$KEY_FILE"
  pnpm exec crx3 -p "$KEY_FILE" -o "$DELIVERY_DIR/$NAME-$VERSION-chrome.crx" \
    "$DELIVERY_DIR/$NAME-$VERSION-chrome.zip"
  rm -f "$KEY_FILE"
fi

# Fail before semantic-release pushes the tag if an artifact is missing or corrupt
for ext in firefox.zip firefox.xpi chrome.zip; do
  f="$DELIVERY_DIR/$NAME-$VERSION-$ext"
  [ -s "$f" ] || { echo "Missing artifact: $f"; exit 1; }
  case "$f" in *.zip | *.xpi) unzip -tq "$f" ;; esac
  unzip -p "$f" manifest.json | jq -e --arg v "$VERSION" '.version == $v' > /dev/null
done

ls -lh "$DELIVERY_DIR"
