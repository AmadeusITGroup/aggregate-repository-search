#!/bin/bash

NAME="aggregate-repository-search"
VERSION=$(jq -r '.version' package.json)
DELIVERY_DIR="dist"

pnpm run build

# Create build directory if it doesn't exist
mkdir -p "$DELIVERY_DIR"

for BROWSER in "firefox" "chrome"; do
    echo "Building for $BROWSER..."
    pnpm run prebuild:$BROWSER

    # Clean previous build
    rm -f "$DELIVERY_DIR/$NAME-$VERSION-$BROWSER.zip"

    # Create zip file
    zip -r "$DELIVERY_DIR/$NAME-$VERSION-$BROWSER.zip" \
        manifest.json \
        bundles/* \
        icons/* \
        out/* \
        -x "*.git*" \
        -x "$DELIVERY_DIR/*"

    echo "ZIP file created at $DELIVERY_DIR/$NAME-$VERSION-$BROWSER.zip"
done
