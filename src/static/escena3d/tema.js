// Tema: los colores de la escena se leen de las variables CSS para que el DOM y
// el WebGL pinten exactamente el mismo hex (sin tone mapping, salida sRGB).

const TINTAS = 8;   // --c0 … --c6 son tintas de hilo; --c7 es la de Pedro (Hilo-0).

export function leerTema() {
  const estilos = getComputedStyle(document.documentElement);
  const v = (nombre, respaldo) => (estilos.getPropertyValue(nombre).trim() || respaldo);
  return {
    oscuro: matchMedia("(prefers-color-scheme: dark)").matches,
    mesa: v("--mesa", "#e9eae6"),
    mesa2: v("--mesa-2", "#dfe0db"),
    papel: v("--papel", "#fbfbf9"),
    grafito: v("--grafito", "#1a1c1e"),
    tenue: v("--tenue", "#585d63"),
    maquina: v("--maquina", "#5d6b66"),
    maquinaOscura: v("--maquina-oscura", "#3f4a47"),
    amarillo: v("--amarillo", "#f5c400"),
    ok: v("--ok", "#157a45"),
    mal: v("--mal", "#c0262e"),
    cambio: v("--cambio", "#ffe58a"),
    tintas: Array.from({ length: TINTAS }, (_, i) => v(`--c${i}`, "#6b6f74")),
    // Materia que no cambia con el turno: acero, caucho y la luz de las lamparitas.
    acero: "#9aa0a3",
    aceroOscuro: "#2a2d30",
    hojaGris: "#b9bcbb",
    lamparaEncendida: "#ffd84a",
    lamparaApagada: "#3a3d40",
    fuenteRotulo: '"Barlow Condensed", "DIN Condensed", "Bahnschrift SemiCondensed", "Arial Narrow", sans-serif',
  };
}

// Tinta del hilo (índice de color igual que claseColor en app.js).
export function tintaDe(tema, nombreHilo) {
  const n = parseInt(String(nombreHilo).split("-")[1], 10);
  if (!Number.isFinite(n)) return tema.tintas[0];
  return tema.tintas[n === 0 ? 7 : (n - 1) % 7];
}

// Mezcla dos colores hex (0–1); devuelve hex.
export function mezclar(a, b, t) {
  const pa = hexRgb(a), pb = hexRgb(b);
  const c = pa.map((x, i) => Math.round(x + (pb[i] - x) * t));
  return "#" + c.map((x) => x.toString(16).padStart(2, "0")).join("");
}

export function hexRgb(hex) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
