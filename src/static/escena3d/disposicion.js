// Disposición de la nave (metros). Determinista a partir de N personas y P prensas:
// el azar nunca toca estas posiciones. El eje x crece hacia la derecha, z hacia
// la cámara; las prensas quedan al fondo (z negativo), la puerta delante a la
// izquierda y la mesa de luz delante a la derecha. Pensada para un marco vertical:
// la profundidad (z) es el eje largo; lo lateral cabe en ±3.3 m.

export const SUELO = { ancho: 16, fondo: 12, x0: -8, z0: -5 };   // x ∈ [-8, 8], z ∈ [-5, 7]

export function distribuir(nPersonas, nPrensas, mutex) {
  const sx = Math.max(0.95, Math.min(1.5, 9 / Math.max(1, nPrensas)));
  const anchoPrensas = (nPrensas - 1) * sx;
  const centroPrensas = 0.3;
  const prensa = (k) => ({ x: centroPrensas - anchoPrensas / 2 + k * sx, z: -2.6 });
  const puestos = [];
  for (let k = 1; k <= Math.max(3, nPersonas); k++) {
    const col = Math.floor((k - 1) / 7), fila = (k - 1) % 7;   // 7 puestos por columna: nunca llegan a las prensas
    puestos.push({ x: -1.75 - col * 0.8, z: 2.15 - fila * 0.68 });
  }
  // Filas de 6 delante (entrada a la izquierda, listos a la derecha), siempre dentro del suelo.
  const enFilas = (k, x0) => ({ x: x0 + 0.62 * (k % 6), z: 4.35 + 0.62 * Math.min(3, Math.floor(k / 6)) });
  return {
    nPersonas, nPrensas, mutex, sx, anchoPrensas,
    prensa,
    pared: { z: -4.3 },
    pupitre: { x: 0.5, z: 0.0, ancho: 1.0, fondo: 0.8, alto: 0.95 },
    rectangulo: { x0: -0.55, x1: 1.55, z0: 0.4, z1: 1.95 },
    barrera: { x: -0.55, z: 1.95, largo: 2.1 },
    baliza: { x: 1.75, z: 2.1 },
    puerta: { x: -2.8, z: 4.0 },
    cola: (k) => enFilas(k, -3.3),
    puesto: (k) => puestos[Math.min(puestos.length, Math.max(1, k)) - 1],
    puestos,
    carril: { x: -1.75, zInicio: 2.5 },
    espere: (k) => ({ x: 1.25 - 0.72 * (k % 3), z: 2.75 + 0.7 * Math.min(5, Math.floor(k / 3)) }),
    dentro: (k, total) => ({ x: 0.5 + (k - (total - 1) / 2) * 0.72, z: 1.2 }),
    colaCandado: (k) => ({ x: -0.1 + 0.72 * (k % 3), z: 2.55 + 0.7 * Math.min(5, Math.floor(k / 3)) }),
    muelle: (slot, k, total) => ({ x: prensa(slot).x + (total > 1 ? (k - (total - 1) / 2) * Math.min(0.62, 2.4 / total) : 0), z: prensa(slot).z + 0.9 }),
    aparcado: (k) => enFilas(k, 1.6),
    salida: { x: -4.4, z: 4.35 },
    mesa: { x: 2.65, z: 2.65, ancho: 1.9, fondo: 1.1, alto: 0.84, reglaX0: 2.65 - 0.82, reglaX1: 2.65 + 0.82 },
    fantasma: { x: centroPrensas - anchoPrensas / 2 + nPrensas * sx, z: -2.6 },
  };
}

// Puntos de vista por capítulo: cada uno mira a un punto y se aleja según cuántas
// prensas haya que encuadrar (la distancia escala, la dirección no).
export function camaraCapitulo(capitulo, d) {
  const f = Math.max(1, (d.anchoPrensas + 2.5) / 6.5);
  const vistas = {
    pupitre: { pos: [2.7, 2.3, 4.7], mira: [0.4, 0.7, 0.7], f: 1 },
    barrera: { pos: [-1.8, 1.8, 5.0], mira: [0.0, 0.6, 1.6], f: 1 },
    planta: { pos: [1.0, 8.6, 9.4], mira: [0.0, 0, 1.4], f },
    nave: { pos: [2.4, 4.4, 8.4], mira: [0.1, 0.4, 0.4], f },
    mesa: { pos: [2.65, 3.9, 5.0], mira: [2.65, 0.84, 2.55], f: 1 },
    banda: { pos: [0.4, 3.0, 11.5], mira: [0.3, 0.5, -0.4], f },
    cargando: { pos: [2.4, 4.4, 8.4], mira: [0.1, 0.4, 0.4], f },
  };
  const v = vistas[capitulo] || vistas.nave;
  return { pos: v.mira.map((m, i) => m + (v.pos[i] - m) * v.f), mira: v.mira };
}

// Cámaras canónicas de captura (16:10, no sembradas, independientes del ratón).
export function camaraCaptura(nombre, d) {
  if (nombre === "mesa") return { pos: [2.65, 3.55, 3.0], mira: [2.65, 0.84, 2.66], fov: 30 };
  const f = Math.max(1, (d.anchoPrensas + 2.5) / 6.5);
  const mira = [0.2, 0.4, 0.3], pos = [3.9, 3.8, 7.8];
  return { pos: mira.map((m, i) => m + (pos[i] - m) * f), mira, fov: 32 };
}

// Campo de visión vertical que mantiene ~42° de campo horizontal en cualquier marco.
export function fovPara(aspecto) {
  const horizontal = 42 * Math.PI / 180;
  const vertical = 2 * Math.atan(Math.tan(horizontal / 2) / Math.max(0.2, aspecto));
  return Math.max(10, Math.min(64, vertical * 180 / Math.PI));
}
