#!/usr/bin/env bash
# Builds the WordPress.org release: dist/vastcr/ and dist/vastcr-<version>.zip.
# Ships built assets, readable source (src/, packages/engine/src), production autoloader only.
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(grep -m1 "^ \* Version:" vastcr.php | awk '{print $3}')
rm -rf dist && mkdir -p dist/vastcr
npm run build
rsync -a --exclude-from=<(sed 's#^/##' .distignore) ./ dist/vastcr/
# Keep human-readable source of bundled JS (WordPress.org guideline), without tooling noise.
mkdir -p dist/vastcr/src dist/vastcr/packages/engine
rsync -a src/ dist/vastcr/src/
rsync -a packages/engine/src dist/vastcr/packages/engine/
cp package.json vite.config.ts dist/vastcr/ 2>/dev/null || true
( cd dist/vastcr && php ../../composer.phar install --no-dev --optimize-autoloader --no-interaction --quiet && rm -f composer.lock )
( cd dist && zip -qr "vastcr-${VERSION}.zip" vastcr )
echo "Built dist/vastcr-${VERSION}.zip"
