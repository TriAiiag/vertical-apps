#!/bin/bash

set -e

ESBUILD=$(grep -c '@esbuild' package-lock.json || echo "0")
LIGHTNINGCSS=$(grep -c 'lightningcss' package-lock.json || echo "0")
TSUP=$(grep -c '"tsup"' package-lock.json || echo "0")

echo "Lockfile validation:"
echo "  esbuild variants: $ESBUILD (expected ≥20)"
echo "  lightningcss variants: $LIGHTNINGCSS (expected ≥12)"
echo "  tsup entries: $TSUP (expected ≥2)"

if [ "$ESBUILD" -lt 20 ] || [ "$LIGHTNINGCSS" -lt 12 ] || [ "$TSUP" -lt 2 ]; then
    echo "❌ FAILED: Lockfile is incomplete"
    echo "Regenerate with: npm install --package-lock-only --legacy-peer-deps"
    exit 1
fi

echo "✅ Lockfile is complete"
