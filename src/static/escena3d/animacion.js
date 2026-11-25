// Animación: cada actor tiene un `valor` (números y vectores) que converge a un
// objetivo. No hay animaciones acumulativas: retroceder, saltar o recargar
// siempre termina en la pose correcta. Las curvas son fuertes a propósito.

export const CURVAS = {
  salida: (t) => 1 - Math.pow(1 - t, 4),                                    // ≈ cubic-bezier(.16,1,.3,1)
  vaiven: (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),  // ease-in-out fuerte
  lineal: (t) => t,
};

export class Actor {
  constructor(valor) {
    this.valor = clonar(valor);
    this.objetivo = clonar(valor);
    this.tween = null;      // { desde, hasta, inicio, duracion, curva }
  }

  // Fija el objetivo; con duración 0 lo aplica en seco (corte).
  ir(objetivo, duracion, curva, ahora) {
    Object.assign(this.objetivo, clonar(objetivo));
    if (!duracion || duracion <= 0) {
      Object.assign(this.valor, clonar(this.objetivo));
      this.tween = null;
      return;
    }
    this.tween = { desde: clonar(this.valor), hasta: clonar(this.objetivo), inicio: ahora, duracion, curva: curva || CURVAS.vaiven };
  }

  // Avanza; devuelve true si sigue en movimiento.
  avanzar(ahora) {
    if (!this.tween) return false;
    const t = Math.min(1, (ahora - this.tween.inicio) / this.tween.duracion);
    const e = this.tween.curva(t);
    for (const clave of Object.keys(this.tween.hasta)) {
      const a = this.tween.desde[clave], b = this.tween.hasta[clave];
      if (Array.isArray(b)) {
        const destino = this.valor[clave];
        for (let i = 0; i < b.length; i++) destino[i] = a[i] + (b[i] - a[i]) * e;
      } else if (typeof b === "number") {
        this.valor[clave] = a + (b - a) * e;
      } else {
        this.valor[clave] = t >= .5 ? b : a;   // Valores discretos cambian a mitad de camino.
      }
    }
    if (t >= 1) this.tween = null;
    return this.tween !== null;
  }
}

// Transitorio: un efecto breve con su propia curva (campana, parpadeo), sin estado persistente.
export class Transitorio {
  constructor(duracion, ahora, fn) { this.inicio = ahora; this.duracion = duracion; this.fn = fn; }
  avanzar(ahora) {
    const t = Math.min(1, (ahora - this.inicio) / this.duracion);
    this.fn(t);
    return t < 1;
  }
}

export function clonar(obj) {
  const salida = {};
  for (const [k, v] of Object.entries(obj)) salida[k] = Array.isArray(v) ? v.slice() : v;
  return salida;
}

// Duración de la transición de pose según la velocidad del reproductor.
// Siempre termina antes del siguiente paso. Por debajo de 220 ms la escena
// "resume": cortes, sin transitorios, en vez de trayectos comprimidos que mientan.
export function duracionTransicion({ duracionPasoMs, reproduciendo, manual, salto, reducida }) {
  if (reducida) return { dur: 200, resumen: true, fundido: true };
  if (salto) return { dur: 120, resumen: true, fundido: false };
  if (manual) return { dur: 420, resumen: false, fundido: false };
  if (!reproduciendo) return { dur: 420, resumen: false, fundido: false };
  const dur = Math.max(120, Math.min(900, 0.6 * duracionPasoMs));
  return { dur, resumen: duracionPasoMs < 220, fundido: false };
}
