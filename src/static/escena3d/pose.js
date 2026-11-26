// Pose = función pura de (resultado, configuración, pasos, i, estadoEnPaso).
// La escena no tiene verdad propia: todo objeto 3D codifica un dato de la
// bitácora o de la configuración; lo demás es textura y ornamento.

import { distribuir } from "./disposicion.js";
import { tintaDe, mezclar } from "./tema.js";

const ESTADOS_DESPIERTOS = new Set(["pide", "candado", "porRevisar", "mira", "revisa", "tiene", "imprime", "devuelve", "listo"]);

// Precalcula lo que no cambia durante una simulación cargada.
export function prepararContexto(r, cfg, pasos, tema, azar) {
  const dict = r.tipo === "complejo";
  const impresoras = dict ? Object.keys(r.estado_inicial) : Array.from({ length: cfg.impresoras_libres }, (_, k) => `ranura ${k + 1}`);
  const personas = r.personas.slice();
  const indice = {};
  personas.forEach((p, k) => { indice[p.nombre] = k; });
  const tMax = Math.max(1, ...r.eventos.map((e) => e.t_fin), ...personas.map((p) => p.t_libera || 0));
  const slotDe = asignarRanuras(r, impresoras, dict);
  const hojas = [];
  personas.forEach((p, k) => {
    for (let j = 0; j < p.paginas; j++) {
      hojas.push({ k, j, giro: azar.entre(-0.07, 0.07), dx: azar.entre(-0.012, 0.012), dz: azar.entre(-0.012, 0.012) });
    }
  });
  const fueraDeOrden = new Set(violacionesDeOrden(personas).map(([x]) => x.nombre));
  return {
    r, cfg, pasos, dict, mutex: r.mutex, impresoras, personas, indice, tMax, slotDe, hojas, fueraDeOrden,
    tintas: Object.fromEntries(personas.map((p) => [p.nombre, tintaDe(tema, p.hilo)])),
    d: distribuir(personas.filter((p) => !p.previo).length, impresoras.length, r.mutex),
    tema,
  };
}

// Convención declarada del contador: con `int` el programa no sabe qué impresora
// usa cada quien. Para dibujar, cada persona ocupa la ranura libre de menor
// índice en el instante en que obtuvo impresora; si no hay ninguna libre (la
// carrera les dio una impresora de más) comparte la de su pareja de choque.
function asignarRanuras(r, impresoras, dict) {
  const slotDe = {};
  if (dict) {
    for (const p of r.personas) if (p.impresora) slotDe[p.nombre] = impresoras.indexOf(p.impresora);
    return slotDe;
  }
  const ocupacion = impresoras.map(() => null);
  const conImpresora = r.personas.filter((p) => p.t_obtiene !== null).sort((a, b) => a.t_obtiene - b.t_obtiene);
  const conflicto = new Set(r.resumen.en_conflicto || []);
  for (const p of conImpresora) {
    const fin = p.t_libera !== null ? p.t_libera : (p.t_fin_impresion !== null ? p.t_fin_impresion : Infinity);
    let k = ocupacion.findIndex((o) => o === null || o.hasta <= p.t_obtiene);
    if (k < 0) {
      // Comparte: primero con alguien marcado en conflicto, si no con quien antes termine.
      k = ocupacion.findIndex((o) => conflicto.has(o.nombre) && conflicto.has(p.nombre));
      if (k < 0) k = ocupacion.reduce((mejor, o, idx) => (o.hasta < ocupacion[mejor].hasta ? idx : mejor), 0);
      ocupacion[k] = { nombre: p.nombre, hasta: Math.max(fin, ocupacion[k].hasta) };
    } else {
      ocupacion[k] = { nombre: p.nombre, hasta: fin };
    }
    slotDe[p.nombre] = k;
  }
  return slotDe;
}

// La misma regla de orden de llegada que valida el servidor (simulacion.validar).
function violacionesDeOrden(personas) {
  const finEspera = (p) => (p.t_revisa !== null ? p.t_revisa : p.t_rendicion);
  const candidatos = personas.filter((p) => p.orden_llegada !== null);
  const violaciones = [];
  for (const x of candidatos) {
    if (x.t_obtiene === null) continue;
    for (const y of candidatos) {
      if (y.orden_llegada >= x.orden_llegada || y.t_solicitud === null) continue;
      const fin = finEspera(y);
      if (y.t_solicitud < x.t_obtiene && (fin === null || x.t_obtiene < fin)) violaciones.push([x, y]);
    }
  }
  return violaciones;
}

function regla(ctx, t) {
  const { reglaX0, reglaX1 } = ctx.d.mesa;
  return reglaX0 + Math.max(0, Math.min(1, t / ctx.tMax)) * (reglaX1 - reglaX0);
}

// ---------------------------------------------------------------
//  Pose durante la reproducción
// ---------------------------------------------------------------

export function calcularPose(ctx, i, est, textoEstado) {
  const { r, pasos, d, dict, mutex, impresoras, personas, slotDe } = ctx;
  const paso = pasos[i];
  const esFinal = paso.tipo === "final";
  const tMs = !Number.isFinite(paso.t) ? ctx.tMax : Math.max(0, paso.t);
  const actual = paso.e ? paso.e.usuario : null;

  // Agrupaciones para repartir sitios (siempre en orden de llegada: determinista).
  const porOrden = (lista) => lista.slice().sort((a, b) => (a.orden_llegada || 0) - (b.orden_llegada || 0));
  const con = (...estados) => porOrden(personas.filter((p) => estados.includes(est.personas[p.nombre].estado)));
  const enCandado = con("candado", "porRevisar"), enEspere = con("mira"), dentro = con("revisa", "devuelve");
  const listos = personas.filter((p) => est.personas[p.nombre].estado === "listo").sort((a, b) => (a.t_libera || 0) - (b.t_libera || 0));
  const rendidos = con("rindio");
  const enMuelle = impresoras.map(() => []);
  for (const p of personas) {
    const e = est.personas[p.nombre];
    if ((e.estado === "tiene" || e.estado === "imprime") && slotDe[p.nombre] !== undefined) enMuelle[slotDe[p.nombre]].push(p);
  }
  enMuelle.forEach((lista) => lista.sort((a, b) => (a.t_obtiene || 0) - (b.t_obtiene || 0)));

  const carros = personas.map((p) => {
    const e = est.personas[p.nombre];
    const slot = slotDe[p.nombre];
    let sitio, rot = 0, visible = true;
    switch (e.estado) {
      case "pide": sitio = d.cola(Math.max(0, (p.orden_llegada || 1) - 1)); rot = -Math.PI / 2; break;
      case "candado": case "porRevisar": sitio = d.colaCandado(enCandado.indexOf(p)); break;
      case "fila": sitio = d.puesto(e.posicion || 1); rot = Math.PI; break;
      case "mira": sitio = d.espere(enEspere.indexOf(p)); break;
      case "revisa": case "devuelve": sitio = d.dentro(dentro.indexOf(p), dentro.length); break;
      case "tiene": case "imprime":
        sitio = slot === undefined ? d.dentro(0, 1) : d.muelle(slot, enMuelle[slot].indexOf(p), enMuelle[slot].length);
        break;
      case "listo": sitio = d.aparcado(listos.indexOf(p)); rot = Math.PI / 2; break;
      case "rindio": { const k = rendidos.indexOf(p); sitio = { x: d.salida.x - 0.7 * (k % 4), z: d.salida.z + 0.7 * Math.floor(k / 4) }; rot = Math.PI / 2; break; }
      default: sitio = d.cola(0);
    }
    return {
      nombre: p.nombre, hilo: p.hilo, tinta: ctx.tintas[p.nombre], x: sitio.x, z: sitio.z, rot, visible,
      lamp: ESTADOS_DESPIERTOS.has(e.estado) ? 1 : 0, estado: e.estado,
      etiqueta: textoEstado ? textoEstado(e) : e.estado,
      enConflicto: est.conflicto.has(p.nombre), activo: actual === p.nombre, previo: p.previo,
    };
  });

  // Hojas: en el carro (blancas), pasando por la prensa, en la bandeja (entintadas),
  // de vuelta en el carro (fajo) o tendidas en la mesa de luz.
  const hojas = ctx.hojas.map((h) => {
    const p = personas[h.k], e = est.personas[p.nombre], carro = carros[h.k];
    const tinta = ctx.tintas[p.nombre];
    const entintada = mezclar(ctx.tema.papel, tinta, 0.55);
    const base = { esc: 1, visible: true, color: ctx.tema.papel, rx: -Math.PI / 2, ry: h.giro, rz: 0 };
    const enCarro = (color) => Object.assign(base, enElCarro(carro, h), { color });
    switch (e.estado) {
      case "imprime": {
        const hechas = Math.floor(e.progreso * p.paginas);
        const slot = slotDe[p.nombre];
        const prensa = slot === undefined ? null : d.prensa(slot);
        const indiceBandeja = prensa ? ordenEnBandeja(ctx, est, enMuelle[slot], p, h.j) : h.j;
        if (h.j < hechas) return Object.assign(base, enBandeja(prensa || carro, indiceBandeja, h), { color: entintada });
        if (h.j === hechas && e.progreso < 1 && prensa) return Object.assign(base, pasando(prensa), { color: entintada });
        return enCarro(ctx.tema.papel);
      }
      case "devuelve": return enCarro(entintada);
      case "listo": return Object.assign(base, enMesa(ctx, pilaEn(ctx, p, est, esFinal), p, h), { color: entintada });
      case "rindio": return enCarro(ctx.tema.hojaGris);
      default: return enCarro(ctx.tema.papel);
    }
  });

  const prensas = impresoras.map((imp, slot) => {
    const ocupantes = enMuelle[slot].filter((p) => est.personas[p.nombre].estado === "imprime");
    return {
      ocupantes: ocupantes.map((p) => p.nombre),
      color: ocupantes.length ? ctx.tintas[ocupantes[ocupantes.length - 1].nombre] : null,
      placa: dict ? imp : null,
      enConflicto: ocupantes.length > 1 || (esFinal && dict && (r.resumen.impresoras_en_conflicto || []).includes(imp)),
    };
  });

  // Pupitre: odómetro (int) o tablero de ganchos (dict). Al final dice la verdad del
  // programa aunque sea incorrecta.
  const pupitre = { modo: dict ? "dict" : "int", valor: dict ? null : est.recurso, fichas: [], banderillas: [] };
  if (dict) {
    impresoras.forEach((imp, gancho) => {
      const anotado = est.recurso[imp];
      const usando = personas.filter((p) => {
        const e = est.personas[p.nombre];
        return (e.estado === "tiene" || e.estado === "imprime") && e.impresora === imp;
      }).map((p) => p.nombre);
      // Cuelgan fichas solo si el registro tiene un nombre: si dice "libre", el gancho queda vacío
      // (con banderilla si alguien imprime ahí): el tablero muestra el dict, igual que la tarjeta.
      const nombres = [];
      if (anotado) { nombres.push(anotado); for (const n of usando) if (!nombres.includes(n)) nombres.push(n); }
      nombres.forEach((nombre, orden) => pupitre.fichas.push({ nombre, gancho, orden, tinta: ctx.tintas[nombre] }));
      const incoherente = nombres.length > 1 || (anotado && !usando.includes(anotado) && est.personas[anotado] && est.personas[anotado].estado !== "devuelve")
        || (!anotado && usando.length > 0);
      if (incoherente) pupitre.banderillas.push(gancho);
    });
  }

  const ocupantesRect = dentro.length;
  const pose = {
    tMs, capitulo: esFinal ? "mesa" : "nave", esFinal, paso: paso.tipo,
    carros, hojas, prensas, pupitre,
    barrera: mutex ? { abierta: est.candado === null, retirada: false } : { abierta: true, retirada: true },
    baliza: mutex ? { encendida: true, ambar: est.candado !== null, nombre: est.candado } : { encendida: false, ambar: false, nombre: null },
    rectangulo: { ocupantes: ocupantesRect, rayado: Boolean(paso.carrera), huella: est.conflicto.size > 0, discontinuo: !mutex },
    campana: mutex && paso.tipo === "devuelve",
    parpadeo: mutex && paso.tipo === "devuelve",
    choque: Boolean(paso.carrera),
    mesa: { pilas: listos.map((p) => pilaEn(ctx, p, est, esFinal)) },
    fantasma: fantasma(ctx, est, esFinal),
    etiquetas: [],
  };
  if (mutex && est.candado) pose.etiquetas.push({ clase: "ambar", texto: `Candado: ${est.candado}`, x: d.baliza.x, y: 1.55, z: d.baliza.z });
  return pose;
}

// Pila de una persona en la mesa de luz: x = tiempo (misma regla de ms que la
// línea de tiempo), fila = prensa, número = orden de llegada. La banderilla solo
// sabe lo que ya saben las tarjetas: choques vistos hasta este paso y, al final,
// el veredicto completo (mezclados y orden de llegada).
function pilaEn(ctx, p, est, esFinal) {
  const slot = ctx.slotDe[p.nombre] !== undefined ? ctx.slotDe[p.nombre] : 0;
  const x0 = regla(ctx, p.t_obtiene || 0);
  const x1 = regla(ctx, p.t_fin_impresion || p.t_obtiene || 0);
  const enConflicto = (ctx.r.resumen.en_conflicto || []).includes(p.nombre);
  const banderilla = (est && est.conflicto.has(p.nombre)) || (esFinal && (enConflicto || ctx.fueraDeOrden.has(p.nombre)));
  return {
    nombre: p.nombre, orden: p.previo ? "P" : String(p.orden_llegada || "?"), fila: slot, filas: ctx.impresoras.length,
    x0, x1, banderilla: Boolean(banderilla), tinta: ctx.tintas[p.nombre], paginas: p.paginas,
  };
}

function enElCarro(carro, h) {
  // Pila sobre la bandeja del carro, con un leve desorden sembrado (nunca el orden).
  const c = Math.cos(carro.rot), s = Math.sin(carro.rot);
  const lx = -0.09 + h.dx, lz = 0.03 + h.dz;
  return { x: carro.x + lx * c + lz * s, y: 0.505 + h.j * 0.005, z: carro.z - lx * s + lz * c, ry: carro.rot + h.giro };
}

function enBandeja(prensa, indice, h) {
  return { x: prensa.x + h.dx, y: 0.47 + indice * 0.005, z: prensa.z + 0.66 + h.dz, rx: -Math.PI / 2 + 0.22, ry: h.giro * 0.5 };
}

function pasando(prensa) {
  return { x: prensa.x, y: 0.99, z: prensa.z + 0.06, rx: -Math.PI / 2 + 0.35, ry: 0 };
}

// En la bandeja compartida las hojas de dos personas se intercalan (Fase A).
function ordenEnBandeja(ctx, est, ocupantes, p, j) {
  if (ocupantes.length <= 1) return j;
  const k = ocupantes.indexOf(p);
  return j * ocupantes.length + Math.max(0, k);
}

// Fila de la mesa (z) para una pila: una por prensa, de atrás hacia delante.
export function zFilaMesa(ctx, fila, filas) {
  const m = ctx.d.mesa;
  const n = Math.max(1, filas);
  const paso = n > 1 ? (m.fondo - 0.36) / (n - 1) : 0;
  return m.z - m.fondo / 2 + 0.18 + fila * paso;
}

function enMesa(ctx, pila, p, h) {
  const m = ctx.d.mesa;
  const esc = pila.filas > 3 ? 0.5 : 0.75;
  const n = Math.max(1, p.paginas);
  const ancho = Math.max(0.02, pila.x1 - pila.x0);
  // Las hojas se abren en abanico entre t_obtiene y t_fin_impresion, sin salirse del ancho real.
  const espaciado = n > 1 ? Math.min(ancho / (n - 1), 0.3 * esc * 0.8) : 0;
  const x = n > 1 ? pila.x0 + h.j * espaciado : (pila.x0 + pila.x1) / 2;
  return { x: x + h.dx * 0.5, y: m.alto + 0.004 + h.j * 0.0035, z: zFilaMesa(ctx, pila.fila, pila.filas) + h.dz * 0.5, esc, ry: h.giro * 0.6 };
}

function fantasma(ctx, est, esFinal) {
  if (!esFinal || ctx.dict) return { visible: false, cuantas: 0, deficit: 0 };
  const diferencia = ctx.r.estado_final - ctx.impresoras.length;
  return { visible: diferencia > 0, cuantas: Math.max(0, diferencia), deficit: Math.max(0, -diferencia) };
}

// ---------------------------------------------------------------
//  Pose de configuración (sin simulación cargada)
// ---------------------------------------------------------------

// Los mismos nombres que reparte el servidor (simulacion.NOMBRES), para rotular
// los carros antes de simular.
const NOMBRES = ["Ana", "Luis", "María", "Carlos", "Sofía", "Jorge", "Lucía", "Diego", "Elena", "Mateo",
  "Valeria", "Andrés", "Camila", "Pablo", "Daniela", "Tomás", "Paula", "Héctor", "Julia", "Iván"];

export function poseConfiguracion(cfg, tema, azar) {
  const dict = cfg.tipo === "complejo";
  const nPrensas = cfg.impresoras_libres + (dict ? 1 : 0);
  const d = distribuir(cfg.usuarios, nPrensas, cfg.mutex);
  const carros = [];
  const hojas = [];
  const paginasDe = (i) => 1 + (i % 3);
  for (let k = 0; k < cfg.usuarios; k++) {
    const sitio = d.cola(k);
    const carro = { nombre: NOMBRES[k] || `Usuario-${k + 1}`, hilo: `Hilo-${k + 1}`, tinta: tema.tintas[k % 7], x: sitio.x, z: sitio.z, rot: -Math.PI / 2, visible: true, lamp: 1, estado: "pide", etiqueta: `${paginasDe(k)} ${paginasDe(k) === 1 ? "página" : "páginas"}`, previo: false };
    carros.push(carro);
    for (let j = 0; j < paginasDe(k); j++) {
      const h = { k, j, giro: azar.entre(-0.07, 0.07), dx: azar.entre(-0.012, 0.012), dz: azar.entre(-0.012, 0.012) };
      hojas.push(Object.assign({ esc: 1, visible: true, color: tema.papel, rx: -Math.PI / 2, ry: h.giro, rz: 0 }, enElCarro(carro, h)));
    }
  }
  if (dict) {
    const muelle = d.muelle(0, 0, 1);
    const pedro = { nombre: "Pedro", hilo: "Hilo-0", tinta: tema.tintas[7], x: muelle.x, z: muelle.z, rot: 0, visible: true, lamp: 1, estado: "imprime", etiqueta: "ya imprimía", previo: true };
    carros.push(pedro);
    const entintada = mezclar(tema.papel, tema.tintas[7], 0.55);
    const h0 = { k: carros.length - 1, j: 0, giro: 0.02, dx: 0, dz: 0 };
    hojas.push(Object.assign({ esc: 1, visible: true, color: entintada, rx: -Math.PI / 2, ry: 0, rz: 0 }, enBandeja(d.prensa(0), 0, h0)));
    hojas.push(Object.assign({ esc: 1, visible: true, color: entintada, rx: -Math.PI / 2, ry: 0, rz: 0 }, pasando(d.prensa(0))));
  }
  const impresoras = dict ? ["IMP-1", ...Array.from({ length: cfg.impresoras_libres }, (_, k) => `IMP-${k + 2}`)] : Array.from({ length: nPrensas }, (_, k) => `ranura ${k + 1}`);
  return {
    d, impresoras, tMs: 0, capitulo: "nave", esFinal: false, paso: "configuracion",
    carros, hojas,
    prensas: impresoras.map((imp, k) => ({ ocupantes: dict && k === 0 ? ["Pedro"] : [], color: dict && k === 0 ? tema.tintas[7] : null, placa: dict ? imp : null, enConflicto: false })),
    pupitre: { modo: dict ? "dict" : "int", valor: dict ? null : cfg.impresoras_libres, fichas: dict ? [{ nombre: "Pedro", gancho: 0, orden: 0, tinta: tema.tintas[7] }] : [], banderillas: [] },
    barrera: cfg.mutex ? { abierta: true, retirada: false } : { abierta: true, retirada: true },
    baliza: cfg.mutex ? { encendida: true, ambar: false, nombre: null } : { encendida: false, ambar: false, nombre: null },
    rectangulo: { ocupantes: 0, rayado: false, huella: false, discontinuo: !cfg.mutex },
    campana: false, parpadeo: false, choque: false,
    mesa: { pilas: [] }, fantasma: { visible: false, cuantas: 0, deficit: 0 }, etiquetas: [],
  };
}
