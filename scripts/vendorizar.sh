#!/usr/bin/env bash
# Descarga una sola vez (con red) las dependencias del navegador y las deja en
# el repositorio para que la demo funcione sin internet:
#   - Three.js r169 (three@0.169.0, MIT): build/three.module.js + LICENSE
#   - Fuentes OFL: Barlow Condensed 700, Atkinson Hyperlegible 400/700 (TTF)
# Uso: scripts/vendorizar.sh          (desde cualquier carpeta)
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION_THREE="0.169.0"
DESTINO_THREE="src/static/vendor/three"
DESTINO_FUENTES="src/static/fonts"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "→ Three.js ${VERSION_THREE} desde registry.npmjs.org"
curl -fsSL "https://registry.npmjs.org/three/-/three-${VERSION_THREE}.tgz" -o "$TMP/three.tgz"
INTEGRIDAD_ESPERADA="$(curl -fsSL "https://registry.npmjs.org/three/${VERSION_THREE}" \
  | python3 -c 'import json,sys; print(json.load(sys.stdin)["dist"]["integrity"])')"
INTEGRIDAD_REAL="sha512-$(openssl dgst -sha512 -binary "$TMP/three.tgz" | base64)"
if [ "$INTEGRIDAD_ESPERADA" != "$INTEGRIDAD_REAL" ]; then
  echo "✗ La integridad del paquete no coincide con la publicada por npm; no se instala." >&2
  exit 1
fi
tar -xzf "$TMP/three.tgz" -C "$TMP"
if grep -q "three.core.js" "$TMP/package/build/three.module.js"; then
  echo "✗ Esta versión no es un único archivo ESM autocontenido." >&2
  exit 1
fi
mkdir -p "$DESTINO_THREE"
cp "$TMP/package/build/three.module.js" "$DESTINO_THREE/three.module.js"
cp "$TMP/package/LICENSE" "$DESTINO_THREE/LICENSE"
echo "$VERSION_THREE" > "$DESTINO_THREE/VERSION.txt"
echo "  ✓ $(du -h "$DESTINO_THREE/three.module.js" | cut -f1) en $DESTINO_THREE (integridad verificada)"

echo "→ Fuentes OFL desde github.com/google/fonts"
mkdir -p "$DESTINO_FUENTES"
BASE="https://raw.githubusercontent.com/google/fonts/main/ofl"
curl -fsSL "$BASE/barlowcondensed/BarlowCondensed-Bold.ttf" -o "$DESTINO_FUENTES/BarlowCondensed-Bold.ttf"
curl -fsSL "$BASE/atkinsonhyperlegible/AtkinsonHyperlegible-Regular.ttf" -o "$DESTINO_FUENTES/AtkinsonHyperlegible-Regular.ttf"
curl -fsSL "$BASE/atkinsonhyperlegible/AtkinsonHyperlegible-Bold.ttf" -o "$DESTINO_FUENTES/AtkinsonHyperlegible-Bold.ttf"
curl -fsSL "$BASE/barlowcondensed/OFL.txt" -o "$DESTINO_FUENTES/OFL-BarlowCondensed.txt"
curl -fsSL "$BASE/atkinsonhyperlegible/OFL.txt" -o "$DESTINO_FUENTES/OFL-AtkinsonHyperlegible.txt"
for f in "$DESTINO_FUENTES"/*.ttf; do
  if ! file "$f" | grep -qi "truetype"; then
    echo "✗ $f no es una fuente TrueType válida." >&2
    exit 1
  fi
done
echo "  ✓ $(ls "$DESTINO_FUENTES"/*.ttf | wc -l | tr -d ' ') fuentes en $DESTINO_FUENTES"
echo "Listo. Reinicia el servidor (python src/app.py) para que use los archivos locales."
