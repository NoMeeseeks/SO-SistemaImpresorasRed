// Aleatoriedad controlada: una semilla por sesión ("tirada") que solo toca
// textura, fase y ornamento. Nada que venga de /api/simular pasa por aquí.

export function semillaSesion() {
  const pedida = new URLSearchParams(location.search).get("tirada");
  if (pedida) return pedida.toUpperCase().slice(0, 8);
  try {
    let s = sessionStorage.getItem("tirada");
    if (!s) { s = generarSemilla(); sessionStorage.setItem("tirada", s); }
    return s;
  } catch (_) {
    return generarSemilla();
  }
}

function generarSemilla() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0].toString(36).toUpperCase().padStart(4, "0").slice(-4);
}

// Generador determinista (mulberry32) sembrado con una cadena.
export function crearAzar(semilla) {
  let h = 1779033703 ^ semilla.length;
  for (let i = 0; i < semilla.length; i++) {
    h = Math.imul(h ^ semilla.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  const azar = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  azar.entre = (lo, hi) => lo + (hi - lo) * azar();
  azar.elegir = (lista) => lista[Math.floor(azar() * lista.length)];
  return azar;
}

// Ruido de valor 2D (interpolación suave de una rejilla aleatoria), para el hormigón.
export function crearRuido(azar, celdas) {
  const n = celdas + 1;
  const rejilla = new Float32Array(n * n);
  for (let i = 0; i < rejilla.length; i++) rejilla[i] = azar();
  const suave = (t) => t * t * (3 - 2 * t);
  return (u, v) => {   // u, v en [0, 1]
    const x = u * celdas, y = v * celdas;
    const x0 = Math.min(celdas - 1, Math.floor(x)), y0 = Math.min(celdas - 1, Math.floor(y));
    const fx = suave(x - x0), fy = suave(y - y0);
    const a = rejilla[y0 * n + x0], b = rejilla[y0 * n + x0 + 1];
    const c = rejilla[(y0 + 1) * n + x0], d = rejilla[(y0 + 1) * n + x0 + 1];
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
  };
}
