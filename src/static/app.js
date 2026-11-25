"use strict";

// ============================================================
//  Elementos de la página
// ============================================================

const formulario = document.getElementById("formulario");
const botonSimular = document.getElementById("boton-simular");
const botonComparar = document.getElementById("boton-comparar");
const cajaError = document.getElementById("error");
const seccionResultado = document.getElementById("resultado");
const seccionComparacion = document.getElementById("comparacion");

const LIMITES = window.LIMITES;
const DEFECTOS = window.DEFECTOS || {};
const valores = { usuarios: 2, impresoras_libres: 1 };
const AVANZADOS = ["pausa_ms", "repeticiones", "tiempo_pagina_ms", "reintento_ms", "llegada_ms"];
const COLORES_HILO = 7;          // El color 7 (gris) se reserva para Pedro (Hilo-0).
const DURACION_REPRODUCCION_MS = 45000;   // La reproducción completa apunta a ~45 s...
const PASO_MINIMO_MS = 450;              // ...sin ir más rápido que esto por paso...
const PASO_MAXIMO_MS = 1500;             // ...ni más lento que esto.

const TITULOS = {
  basico_sin: "Contador · sin candado",
  basico_mutex: "Contador · con candado y fila",
  complejo_sin: "Lista con nombres · sin candado",
  complejo_mutex: "Lista con nombres · con candado y fila",
};

// ============================================================
//  Utilidades
// ============================================================

function escapar(texto) {
  return String(texto)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function numeroHilo(nombreHilo) {
  const n = parseInt(nombreHilo.split("-")[1], 10);
  return Number.isFinite(n) ? n : 1;
}

function claseColor(nombreHilo) {
  const n = numeroHilo(nombreHilo);
  return "hilo-c" + (n === 0 ? 7 : (n - 1) % COLORES_HILO);
}

function lista(nombres) {
  if (nombres.length <= 1) return nombres.join("");
  return nombres.slice(0, -1).join(", ") + " y " + nombres[nombres.length - 1];
}

function ms(valor) {
  return valor.toFixed(valor < 10 ? 2 : 1) + " ms";
}

function plural(n, singular, plurales) {
  return `${n} ${n === 1 ? singular : plurales}`;
}

function mayuscula(texto) {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

// Con "prefers-reduced-motion" el desplazamiento de la página no se anima.
const DESPLAZAMIENTO = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

// ------------------------------------------------------------
//  Enganches para la escena 3D y la impresión (módulos aparte).
//  app.js sigue siendo la única fuente de verdad: solo anuncia lo que pasa
//  con CustomEvent en document. Si nadie escucha, no cambia nada.
// ------------------------------------------------------------

function emitir(nombre, detalle, cancelable) {
  return document.dispatchEvent(new CustomEvent(nombre, { detail: detalle || {}, cancelable: Boolean(cancelable) }));
}

// La configuración tal como está en el formulario (sin pedir nada al servidor).
function configuracionActual(origen) {
  const fd = new FormData(formulario);
  const avanzados = {};
  for (const campo of AVANZADOS) {
    const valor = Number(fd.get(campo));
    avanzados[campo] = fd.get(campo) !== "" && Number.isFinite(valor) ? valor : DEFECTOS[campo];
  }
  return {
    tipo: fd.get("tipo"), mutex: fd.get("mutex") === "mutex",
    usuarios: valores.usuarios, impresoras_libres: valores.impresoras_libres,
    avanzados, origen: origen || "formulario",
  };
}

function emitirConfiguracion(origen) {
  emitir("escena:configurar", configuracionActual(origen));
}

function hayLibres(tipo, estado) {
  if (estado === null || estado === undefined) return false;
  if (tipo === "basico") return estado > 0;
  return Object.values(estado).some((u) => u === null);
}

// Describe el estado del recurso en palabras.
function describir(tipo, estado) {
  if (estado === null || estado === undefined) return "";
  if (tipo === "basico") {
    if (estado <= 0) return "no hay impresoras libres";
    return estado === 1 ? "hay 1 impresora libre" : `hay ${estado} impresoras libres`;
  }
  const libres = Object.keys(estado).filter((k) => estado[k] === null);
  if (libres.length === 0) return "todas las impresoras están ocupadas";
  if (libres.length === 1) return `${libres[0]} está libre`;
  return `están libres ${lista(libres)}`;
}

// Lo que ve una persona al revisar antes de devolver su impresora.
function describirAlDevolver(r, e) {
  if (r.tipo === "basico") return `el contador marca ${e.antes}`;
  const imp = e.detalle.impresora;
  const dueno = e.antes[imp];
  return `${imp} figura ${dueno ? "a nombre de " + dueno : "libre"}`;
}

// Estado del recurso como fichas (para la vista técnica). null → "—".
function htmlEstado(tipo, estado, anterior) {
  if (estado === null || estado === undefined) return '<span class="tenue">—</span>';
  const comparar = anterior !== undefined && anterior !== null;
  if (tipo === "basico") {
    const cambio = comparar && anterior !== estado;
    return `<span class="estado-basico${cambio ? " cambio" : ""}">` +
           `<strong>${estado}</strong> libre${estado === 1 ? "" : "s"}</span>`;
  }
  const fichas = Object.entries(estado).map(([imp, usr]) => {
    const cambio = comparar && anterior[imp] !== usr;
    const libre = usr === null;
    return `<span class="ficha${libre ? " libre" : ""}${cambio ? " cambio" : ""}">` +
           `<span class="ficha-imp">${escapar(imp)}</span>` +
           `<span class="ficha-usr">${libre ? "libre" : escapar(usr)}</span></span>`;
  });
  return `<span class="estado-complejo">${fichas.join("")}</span>`;
}

// ============================================================
//  Paso 3: contadores con botones + y −
// ============================================================

function actualizarContadores() {
  for (const campo of Object.keys(valores)) {
    const [minimo, maximo] = LIMITES[campo];
    document.getElementById("valor-" + campo).textContent = valores[campo];
    formulario.querySelector(`.menos[data-campo="${campo}"]`).disabled = valores[campo] <= minimo;
    formulario.querySelector(`.mas[data-campo="${campo}"]`).disabled = valores[campo] >= maximo;
  }
}

formulario.querySelectorAll(".contador-control button").forEach((boton) => {
  boton.addEventListener("click", () => {
    const campo = boton.dataset.campo;
    const [minimo, maximo] = LIMITES[campo];
    const delta = boton.classList.contains("mas") ? 1 : -1;
    valores[campo] = Math.min(maximo, Math.max(minimo, valores[campo] + delta));
    actualizarContadores();
    emitirConfiguracion(campo);
  });
});

// Los radios y las opciones avanzadas: cualquier cambio reconfigura la escena.
formulario.addEventListener("change", (evento) => emitirConfiguracion(evento.target.name || "formulario"));

// Escenarios recomendados: configuran el formulario completo y simulan.
const PREAJUSTES = {
  "choque-tomar": { tipo: "basico", mutex: "sin", usuarios: 2, impresoras_libres: 1,
    pausa_ms: 10, llegada_ms: 5, reintento_ms: 5, tiempo_pagina_ms: 20, repeticiones: 10 },
  // Dos esperan preguntando; cuando la primera devuelve la impresora, las dos la ven libre a la vez.
  "choque-devolver": { tipo: "basico", mutex: "sin", usuarios: 3, impresoras_libres: 1,
    pausa_ms: 10, llegada_ms: 15, reintento_ms: 5, tiempo_pagina_ms: 20, repeticiones: 10 },
  "fila": { tipo: "complejo", mutex: "mutex", usuarios: 3, impresoras_libres: 1,
    pausa_ms: 10, llegada_ms: 5, reintento_ms: 5, tiempo_pagina_ms: 20, repeticiones: 10 },
};

function aplicarPreajuste(p) {
  formulario.querySelector(`input[name="tipo"][value="${p.tipo}"]`).checked = true;
  formulario.querySelector(`input[name="mutex"][value="${p.mutex}"]`).checked = true;
  valores.usuarios = p.usuarios;
  valores.impresoras_libres = p.impresoras_libres;
  actualizarContadores();
  for (const campo of ["pausa_ms", "llegada_ms", "reintento_ms", "tiempo_pagina_ms", "repeticiones"]) {
    formulario.elements[campo].value = p[campo];
  }
  emitirConfiguracion("preajuste");   // Los `checked = true` por código no disparan `change`.
}

formulario.querySelectorAll("[data-preajuste]").forEach((boton) => {
  boton.addEventListener("click", () => {
    aplicarPreajuste(PREAJUSTES[boton.dataset.preajuste]);
    simular();
  });
});

// ============================================================
//  Comunicación con el servidor
// ============================================================

function claveSeleccionada() {
  const fd = new FormData(formulario);
  return `${fd.get("tipo")}_${fd.get("mutex")}`;
}

function configuracion(versiones) {
  const fd = new FormData(formulario);
  const cfg = { versiones, usuarios: valores.usuarios, impresoras_libres: valores.impresoras_libres };
  for (const campo of AVANZADOS) {
    const valor = Number(fd.get(campo));
    if (fd.get(campo) !== "" && Number.isFinite(valor)) {
      cfg[campo] = valor;
    } else {
      cfg[campo] = DEFECTOS[campo];
      formulario.elements[campo].value = DEFECTOS[campo];   // Se ve con qué valor corrió.
    }
  }
  return cfg;
}

// Solo una simulación a la vez: mientras el servidor trabaja se bloquean todos
// los botones que lanzan otra, y la etiqueta del botón vuelve siempre a la original.
let simulacionEnCurso = false;
const BOTONES_DE_ACCION = "#boton-simular, #boton-comparar, [data-preajuste], [data-probar], [data-ver]";

function bloquearAcciones(bloquear) {
  document.querySelectorAll(BOTONES_DE_ACCION).forEach((b) => { b.disabled = bloquear; });
}

async function pedirSimulacion(versiones, boton, textoCargando) {
  cajaError.hidden = true;
  if (simulacionEnCurso) return null;
  if (!formulario.checkValidity()) {
    formulario.querySelector("details.avanzado").open = true;   // El campo inválido puede estar plegado.
    formulario.reportValidity();
    return null;
  }
  simulacionEnCurso = true;
  if (!boton.dataset.textoOriginal) boton.dataset.textoOriginal = boton.textContent;
  bloquearAcciones(true);
  boton.textContent = textoCargando;
  emitir("escena:cargando", { versiones });
  try {
    const respuesta = await fetch("/api/simular", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(configuracion(versiones)),
    });
    const esJson = (respuesta.headers.get("content-type") || "").includes("json");
    const datos = esJson ? await respuesta.json() : { error: `El servidor falló (código ${respuesta.status}).` };
    if (!respuesta.ok) throw new Error(datos.error || "No se pudo ejecutar la simulación.");
    return datos;
  } catch (error) {
    cajaError.textContent = error.message;
    cajaError.hidden = false;
    emitir("escena:error", { mensaje: error.message });
    return null;
  } finally {
    boton.textContent = boton.dataset.textoOriginal;
    bloquearAcciones(false);
    simulacionEnCurso = false;
  }
}

// ============================================================
//  Construcción de la historia paso a paso
// ============================================================

// Texto de la alerta de condición de carrera para un choque entre dos operaciones.
function textoChoque(r, choque, a, b) {
  const A = a.usuario, B = b.usuario;
  const imp = choque.impresora;
  const fin = " ¡Aquí ocurre la condición de carrera!";
  if (choque.tipo === "asignar/asignar") {
    if (r.tipo === "basico") {
      const vieron = a.antes === b.antes
        ? `los dos vieron ${plural(b.antes, "impresora libre", "impresoras libres")}`
        : `${A} vio ${plural(a.antes, "impresora libre", "impresoras libres")} y ${B} vio ${b.antes}`;
      return `${B} revisó cuando ${A} todavía no había restado: ${vieron} y los dos restaron 1, ` +
        `así que el contador baja solo 1 en vez de 2.${fin}`;
    }
    return `${B} revisó cuando ${A} todavía no había anotado su nombre: los dos vieron ${imp} libre y ` +
      `los dos anotaron su nombre, así que en la lista solo queda el último.${fin}`;
  }
  if (choque.tipo === "liberar/liberar") {
    if (r.tipo === "basico") {
      return `${A} y ${B} devuelven a la vez: los dos leyeron ${b.antes} y los dos escribieron ${b.antes + 1}, ` +
        `así que se perdió una suma.${fin}`;
    }
    return `${A} y ${B} devuelven ${imp} a la vez, aunque solo una de las dos personas debería tenerla.${fin}`;
  }
  const accionB = b.operacion === "asignar" ? "toma una impresora" : "devuelve su impresora";
  const accionA = a.operacion === "asignar" ? "tomando" : "devolviendo";
  const que = r.tipo === "basico" ? "uno de los dos cambios al contador se pierde" : `uno de los dos cambios sobre ${imp} se pierde`;
  return `${B} ${accionB} mientras ${A} todavía está ${accionA} la suya: ${que}.${fin}`;
}

// Convierte la bitácora de los hilos en pasos narrados, ordenados en el tiempo.
// Cada paso tiene: tipo, t (ms), e (evento o {usuario, hilo}), idx (índice del
// evento), texto y, a veces, alerta y carrera (personas implicadas).
function construirPasos(r, cfg) {
  const pasos = [];
  const participantes = r.personas.filter((p) => !p.previo);
  const previos = r.personas.filter((p) => p.previo);
  const llegada = cfg.llegada_ms > 0 ? `casi al mismo tiempo (una cada ${cfg.llegada_ms} ms)` : "al mismo tiempo";
  let inicio = `${participantes.length} personas mandan a imprimir ${llegada}. Al empezar, ${describir(r.tipo, r.estado_inicial)}`;
  for (const p of previos) {
    inicio += `; ${p.impresora} la está usando ${p.nombre} desde antes (le quedan ${plural(p.paginas, "página", "páginas")}) y la devolverá cuando termine`;
  }
  inicio += ". Cada persona imprime entre 1 y 3 páginas y devuelve la impresora al terminar.";
  pasos.push({ tipo: "inicio", t: -1, texto: inicio });

  const tomaCandado = r.mutex ? " toma el candado 🔒 y" : "";
  const sueltaCandado = r.mutex ? " Suelta el candado 🔓." : "";
  const yaEsperaron = new Set();

  r.eventos.forEach((e, idx) => {
    const quien = e.usuario;
    const d = e.detalle;
    switch (e.operacion) {
      case "esperar": {
        yaEsperaron.add(quien);
        const delante = d.delante || [];
        let vio;
        if (hayLibres(r.tipo, e.antes) && delante.length) {
          vio = `${describir(r.tipo, e.antes)}, pero ${lista(delante)} ${delante.length > 1 ? "pidieron" : "pidió"} antes → respeta el turno`;
        } else {
          vio = describir(r.tipo, e.antes);
        }
        pasos.push({ tipo: "fila", t: e.t_inicio, e, idx,
          texto: `${quien} toma el candado 🔒 y revisa: ${vio}. Se pone en la fila (puesto ${d.posicion}) ` +
                 "y suelta el candado 🔓 mientras espera a que le avisen." });
        if (d.rindio) {
          pasos.push({ tipo: "rindio", t: e.t_fin, e, idx,
            texto: `${quien} se cansó de esperar en la fila (${(d.espera_s || 0).toFixed(1)} s) y se fue sin imprimir.` });
        }
        break;
      }
      case "reintentar": {
        const veces = d.intentos_fallidos;
        const texto = veces > 1
          ? `${quien} revisa: ${describir(r.tipo, e.antes)}. Sin candado no hay fila ni aviso: vuelve a preguntar ` +
            `una y otra vez (preguntó ${veces} veces sin éxito durante ${ms(e.t_fin - e.t_inicio)}).`
          : `${quien} revisa: ${describir(r.tipo, e.antes)}. Sin candado no hay fila ni aviso: tendrá que volver a preguntar.`;
        pasos.push({ tipo: "mira", t: e.t_inicio, e, idx, texto });
        if (d.rindio) {
          pasos.push({ tipo: "rindio", t: e.t_fin, e, idx,
            texto: `${quien} se cansó de preguntar (${veces} veces) y se fue sin imprimir.` });
        }
        break;
      }
      case "asignar": {
        // Solo llegan los intentos exitosos; los fallidos van agrupados en "reintentar".
        let prefijo;
        if (yaEsperaron.has(quien)) prefijo = `Le toca a ${quien}. Toma el candado 🔒 y revisa`;
        else if (d.numero_intento > 1) prefijo = `${quien} vuelve a revisar (intento ${d.numero_intento})`;
        else prefijo = `${quien}${tomaCandado} revisa la información`;
        pasos.push({ tipo: "revisa", t: e.t_inicio, e, idx, texto: `${prefijo}: ${describir(r.tipo, e.antes)}.` });
        const que = r.tipo === "basico" ? "una impresora" : e.resultado;
        const cambio = r.tipo === "basico"
          ? `resta 1 al contador, que queda en ${e.despues}`
          : `anota su nombre junto a ${e.resultado}`;
        pasos.push({ tipo: "toma", t: e.t_fin, e, idx, texto: `${quien} se queda con ${que} y ${cambio}.${sueltaCandado}` });
        break;
      }
      case "imprimir": {
        const donde = r.tipo === "complejo" ? ` en ${d.impresora}` : "";
        const persona = r.personas.find((p) => p.nombre === quien);
        if (persona && persona.previo) break;   // Pedro ya estaba imprimiendo: no hay paso de inicio.
        pasos.push({ tipo: "imprime", t: e.t_inicio, e, idx,
          texto: `${quien} empieza a imprimir ${plural(e.resultado, "página", "páginas")}${donde}.` });
        break;
      }
      case "liberar": {
        pasos.push({ tipo: "termina", t: e.t_inicio, e, idx,
          texto: `${quien} terminó de imprimir. ${r.mutex ? "Toma el candado 🔒 y revisa" : "Revisa"}: ${describirAlDevolver(r, e)}.` });
        let cambio;
        let alerta;
        if (r.tipo === "basico") {
          cambio = `devuelve la impresora: suma 1 al contador, que queda en ${e.despues}`;
        } else {
          const imp = d.impresora;
          const dueno = e.antes[imp];
          if (dueno === quien) {
            cambio = `devuelve ${imp}: borra su nombre y la impresora queda libre`;
          } else if (dueno) {
            cambio = `devuelve ${imp}: borra el nombre anotado (el de ${dueno}) y la impresora queda libre`;
            alerta = `${imp} estaba a nombre de ${dueno} y no de ${quien}: ${quien} está liberando una impresora que el registro ya no le atribuye.`;
          } else {
            cambio = `devuelve ${imp}: escribe "libre" donde ya decía libre`;
            alerta = `${imp} ya figuraba libre (nadie la tenía anotada): ${quien} está liberando una impresora que el registro ya no le atribuye.`;
          }
        }
        pasos.push({ tipo: "devuelve", t: e.t_fin, e, idx, alerta,
          texto: `${quien} ${cambio}.${r.mutex ? " Suelta el candado 🔓 y avisa a la fila 🔔." : ""}` });
        break;
      }
      default:
        break;
    }
  });

  // Con candado: si alguien tardó en poder revisar, es porque el candado estaba ocupado.
  if (r.mutex) {
    for (const p of participantes) {
      if (p.t_consulta !== null && p.t_consulta - p.t_solicitud > 0.5) {
        pasos.push({ tipo: "candado", t: p.t_solicitud, e: { usuario: p.nombre, hilo: p.hilo },
          texto: `${p.nombre} quiere revisar las impresoras, pero el candado está ocupado: espera a que lo suelten.` });
      }
    }
  }

  pasos.sort((a, b) => a.t - b.t);

  // Alertas de condición de carrera: las calcula el servidor (dos operaciones
  // que modifican el recurso con ventanas solapadas; en la lista con nombres,
  // sobre la misma impresora). Se cuelgan del paso en que la segunda revisa.
  for (const choque of r.choques || []) {
    const a = r.eventos[choque.primero];
    const b = r.eventos[choque.segundo];
    const paso = pasos.find((p) => p.idx === choque.segundo && (p.tipo === "revisa" || p.tipo === "termina"));
    if (!paso) continue;
    const aviso = textoChoque(r, choque, a, b);
    paso.alerta = paso.alerta ? `${aviso} ${paso.alerta}` : aviso;
    paso.carrera = [...(paso.carrera || []), a.usuario, b.usuario];
  }

  const res = r.resumen;
  const pedro = previos.find((p) => p.imprimio);
  let fin = `Fin de la simulación: ${res.imprimieron} de ${res.total} personas imprimieron` +
    `${pedro ? ` y ${pedro.nombre} devolvió ${pedro.impresora}` : ""}. `;
  fin += r.tipo === "basico"
    ? `El contador marca ${r.estado_final} (empezó en ${r.estado_inicial}).`
    : `Al final, ${describir(r.tipo, r.estado_final)} (al empezar, ${describir(r.tipo, r.estado_inicial)}).`;
  pasos.push({ tipo: "final", t: Infinity, texto: fin });
  return pasos;
}

// Calcula cómo están el recurso, las personas, la fila y el candado tras el paso i.
function estadoEnPaso(r, pasos, i) {
  let recurso = r.estado_inicial;
  let candado = null;
  const fila = [];
  const personas = {};
  const enCarrera = new Set();
  for (const p of r.personas) {
    personas[p.nombre] = {
      hilo: p.hilo, posicion: null, intentos: 0, progreso: 0, datos: p,
      estado: p.previo ? "imprime" : "pide",
      impresora: p.previo ? p.impresora : null,
    };
  }

  const turnos = {};
  for (let k = 0; k <= i; k++) {
    const p = pasos[k];
    if (!p.e) continue;
    const persona = personas[p.e.usuario];
    const quitarDeFila = () => { const j = fila.indexOf(p.e.usuario); if (j >= 0) fila.splice(j, 1); };
    switch (p.tipo) {
      case "candado": persona.estado = "candado"; break;
      case "fila": persona.estado = "fila"; fila.push(p.e.usuario); turnos[p.e.usuario] = p.e.detalle.turno || 0; break;
      case "rindio": persona.estado = "rindio"; quitarDeFila(); break;
      case "mira": persona.estado = "mira"; persona.intentos = p.e.detalle.intentos_fallidos; break;
      case "revisa": persona.estado = "revisa"; quitarDeFila(); if (r.mutex) candado = p.e.usuario; break;
      case "toma":
        persona.estado = "tiene";
        persona.impresora = r.tipo === "basico" ? "una impresora" : p.e.resultado;
        recurso = p.e.despues;
        candado = null;
        break;
      case "imprime": persona.estado = "imprime"; break;
      case "termina": persona.estado = "devuelve"; if (r.mutex) candado = p.e.usuario; break;
      case "devuelve": persona.estado = "listo"; persona.impresora = null; recurso = p.e.despues; candado = null; break;
      default: break;
    }
    if (p.carrera) p.carrera.forEach((nombre) => enCarrera.add(nombre));
  }

  // La fila se atiende por número de turno (el orden en que pidieron), no por quién entró antes.
  fila.sort((a, b) => turnos[a] - turnos[b]);
  fila.forEach((nombre, k) => { personas[nombre].posicion = k + 1; });
  // Quien esperaba el candado y ve que ya está libre va a revisar enseguida.
  if (candado === null) {
    for (const persona of Object.values(personas)) if (persona.estado === "candado") persona.estado = "porRevisar";
  }

  // Avance de la impresión según el instante del paso actual.
  const tiempo = pasos[i].t;
  for (const persona of Object.values(personas)) {
    if (persona.estado !== "imprime") continue;
    const inicio = persona.datos.t_obtiene;
    const fin = persona.datos.t_fin_impresion;
    persona.progreso = fin > inicio ? Math.max(0, Math.min(1, (tiempo - inicio) / (fin - inicio))) : 1;
  }

  // Al final se marcan las personas que imprimieron a la vez en la misma impresora.
  const conflicto = new Set(enCarrera);
  if (pasos[i].tipo === "final") (r.resumen.en_conflicto || []).forEach((nombre) => conflicto.add(nombre));
  const mirando = Object.keys(personas).filter((nombre) => personas[nombre].estado === "mira");
  return { recurso, candado, fila, mirando, personas, conflicto, tiempo };
}

// ============================================================
//  Reproductor
// ============================================================

const reproductor = { r: null, cfg: null, pasos: [], i: 0, temporizador: null, factorVelocidad: 1 };

// Milisegundos por paso: adaptados al número de pasos y al selector de velocidad.
function velocidadPaso() {
  const base = Math.min(PASO_MAXIMO_MS, Math.max(PASO_MINIMO_MS, DURACION_REPRODUCCION_MS / reproductor.pasos.length));
  return base / reproductor.factorVelocidad;
}

function cargarEnReproductor(r, cfg) {
  detener();
  reproductor.r = r;
  reproductor.cfg = cfg;
  reproductor.pasos = construirPasos(r, cfg);
  reproductor.i = 0;
  seccionResultado.hidden = false;
  seccionResultado.innerHTML = htmlReproductorBase(r);
  conectarControles();
  emitirCarga();
  dibujar();
  reproducir();
}

// Lo que la escena necesita para precalcular una simulación cargada.
function emitirCarga() {
  const { r, cfg, pasos } = reproductor;
  if (!r) return;
  emitir("escena:cargar", {
    r, cfg, pasos,
    estadoEn: (i) => estadoEnPaso(r, pasos, i),
    hueco: seccionResultado.querySelector(".escena3d-hueco"),
  });
}

// Estado del reproductor para quien lo necesite (impresión, escena).
function estadoReproductor() {
  const { r, cfg, pasos, i } = reproductor;
  return { r, cfg, pasos, i, reproduciendo: Boolean(reproductor.temporizador), factorVelocidad: reproductor.factorVelocidad };
}

function htmlReproductorBase(r) {
  const est = r.estadistica;
  const participantes = r.personas.filter((p) => !p.previo).length;
  const previos = r.personas.filter((p) => p.previo).map((p) => p.nombre);
  const quienes = `${plural(participantes, "persona", "personas")}` +
    `${previos.length ? ` + ${lista(previos)} (ya imprimía)` : ""} · ${plural(r.personas.length, "hilo", "hilos")}`;
  const nota = est.repeticiones > 1
    ? ` · se muestra la repetición ${r.repeticion_mostrada} de ${est.repeticiones}${r.correcto ? "" : " (una de las que salió mal)"}`
    : "";
  return `
    <div class="resultado-cabecera">
      <div>
        <p class="sobretitulo">Simulación</p>
        <h2>${escapar(TITULOS[r.clave])}</h2>
        <p class="tenue pequeno">${escapar(r.titulo)} · ${escapar(quienes)}${escapar(nota)}</p>
      </div>
      <div class="controles" role="group" aria-label="Controles de la reproducción">
        <button type="button" data-accion="inicio">⏮ Inicio</button>
        <button type="button" data-accion="anterior">◀ Anterior</button>
        <button type="button" data-accion="play" class="boton-play">▶ Reproducir</button>
        <button type="button" data-accion="siguiente">Siguiente ▶</button>
        <button type="button" data-accion="final">Final ⏭</button>
        <select data-velocidad aria-label="Velocidad de la reproducción">
          <option value="0.5">Lento</option>
          <option value="1" selected>Velocidad normal</option>
          <option value="2">Rápido</option>
          <option value="4">Muy rápido</option>
        </select>
      </div>
    </div>
    <div class="progreso"><div class="progreso-barra"></div></div>
    <p class="progreso-texto tenue pequeno"></p>

    <div class="escenario">
      <div class="escenario-recurso">
        <h3>Información compartida <span class="tenue pequeno">(recurso compartido)</span></h3>
        <div class="recurso"></div>
        ${r.mutex ? '<div class="candado"></div>' : ""}
        <div class="fila-espera"></div>
      </div>
      <div class="escenario-personas">
        <h3>Personas <span class="tenue pequeno">(hilos)</span></h3>
        <div class="personas"></div>
      </div>
    </div>

    <h3 class="titulo-narracion">¿Qué está pasando?</h3>
    <ol class="narracion"></ol>
    <div class="veredicto-contenedor"></div>

    <section class="paso paso-cuatro" data-capitulo="mesa">
      <h2><span class="numero">4</span> <span class="pregunta">Imprimir el pliego</span></h2>
      <ol class="etapas" aria-label="Etapas que recoge el pliego">
        <li class="hecha">Recurso</li><li class="hecha">Candado</li><li class="hecha">Personas</li>
        <li class="etapa-reproduccion">Reproducción</li><li class="etapa-veredicto">Veredicto</li><li class="pliego">Pliego</li>
      </ol>
      <div class="acciones">
        <button type="button" class="boton-principal" data-imprimir>Imprimir el pliego</button>
        <p class="nota">Ensambla en pantalla el resumen de cada etapa, captura la escena y abre el diálogo de impresión (orden de trabajo en A4).</p>
      </div>
    </section>

    <div class="escena3d-hueco" aria-hidden="true"></div>
    <details class="tecnico">
      <summary>Ver detalle técnico de los hilos</summary>
      ${htmlDetalleTecnico(r)}
    </details>`;
}

function dibujar() {
  const { r, cfg, pasos, i } = reproductor;
  const paso = pasos[i];
  const est = estadoEnPaso(r, pasos, i);
  const $ = (sel) => seccionResultado.querySelector(sel);

  // Progreso
  $(".progreso-barra").style.width = ((i / (pasos.length - 1)) * 100) + "%";
  const instante = Number.isFinite(paso.t) && paso.t >= 0 ? ` · t = ${ms(paso.t)}` : "";
  $(".progreso-texto").textContent = `Paso ${i + 1} de ${pasos.length}${instante}`;

  // Recurso compartido y fila
  $(".recurso").innerHTML = htmlRecurso(r, est, paso);
  $(".fila-espera").innerHTML = htmlFila(r, cfg, est);

  // Candado
  if (r.mutex) {
    $(".candado").innerHTML = est.candado
      ? `🔒 Candado <strong>ocupado</strong> por ${escapar(est.candado)}`
      : "🔓 Candado <strong>libre</strong>";
    $(".candado").classList.toggle("ocupado", Boolean(est.candado));
  }

  // Personas
  $(".personas").innerHTML = Object.entries(est.personas).map(([nombre, p]) =>
    htmlPersona(nombre, p, est.conflicto.has(nombre), Boolean(paso.e) && paso.e.usuario === nombre)).join("");

  // Narración
  $(".narracion").innerHTML = pasos.slice(0, i + 1).map((p, k) => `
    <li class="${k === i ? "actual" : ""} paso-${p.tipo}">
      ${p.e ? `<span class="chip-hilo ${claseColor(p.e.hilo)}">${escapar(p.e.hilo)}</span>` : ""}
      <span>${escapar(p.texto)}</span>
      ${p.alerta ? `<div class="alerta">⚠️ ${escapar(p.alerta)}</div>` : ""}
    </li>`).join("");
  $(".narracion").scrollTop = $(".narracion").scrollHeight;

  // Veredicto (solo al final)
  $(".veredicto-contenedor").innerHTML = paso.tipo === "final" ? htmlVeredicto(r, cfg) : "";
  conectarVeredicto();

  // Botones
  const play = $('[data-accion="play"]');
  play.textContent = reproductor.temporizador ? "⏸ Pausar"
    : (i === pasos.length - 1 ? "↺ Repetir" : "▶ Reproducir");
  $('[data-accion="inicio"]').disabled = i === 0;
  $('[data-accion="anterior"]').disabled = i === 0;
  $('[data-accion="siguiente"]').disabled = i === pasos.length - 1;
  $('[data-accion="final"]').disabled = i === pasos.length - 1;

  // Paso 4: qué etapas ya se pueden recoger en el pliego.
  $(".etapa-reproduccion").classList.toggle("hecha", i > 0);
  $(".etapa-veredicto").classList.toggle("hecha", paso.tipo === "final");

  // La escena 3D recibe exactamente el mismo estado que acaba de dibujarse.
  emitir("escena:paso", {
    i, total: pasos.length, paso, est, r, cfg, pasos,
    duracionPasoMs: velocidadPaso(), reproduciendo: Boolean(reproductor.temporizador),
    factorVelocidad: reproductor.factorVelocidad,
  });
}

function htmlRecurso(r, est, paso) {
  const estado = est.recurso;
  const cambio = paso.e && (paso.tipo === "toma" || paso.tipo === "devuelve");
  if (r.tipo === "basico") {
    const iconos = estado > 0 ? "🖨️".repeat(Math.min(estado, 10)) : "—";
    return `<div class="contador-recurso${cambio ? " pulso" : ""}">
        <span class="contador-numero">${estado}</span>
        <span>impresora${estado === 1 ? "" : "s"} libre${estado === 1 ? "" : "s"}</span>
        <span class="iconos" aria-hidden="true">${iconos}</span>
      </div>
      <code class="codigo-estado">libres = ${estado}</code>`;
  }
  const esFinal = paso.tipo === "final";
  const enConflictoFinal = new Set(esFinal ? (r.resumen.impresoras_en_conflicto || []) : []);
  const filas = Object.entries(estado).map(([imp, usr]) => {
    const cambiada = cambio && (paso.e.resultado === imp || paso.e.detalle.impresora === imp);
    const enConflicto = enConflictoFinal.has(imp);
    return `<div class="impresora${usr === null ? " libre" : ""}${cambiada ? " pulso" : ""}${enConflicto ? " conflicto" : ""}">
      <span class="impresora-icono" aria-hidden="true">🖨️</span>
      <strong>${escapar(imp)}</strong>
      <span>${usr === null ? "libre" : "la tiene " + escapar(usr)}</span>
    </div>`;
  }).join("");
  return `<div class="impresoras">${filas}</div>`;
}

function htmlFila(r, cfg, est) {
  if (r.mutex) {
    const contenido = est.fila.length
      ? est.fila.map((nombre, k) => `<span class="ficha-fila">${k + 1}. ${escapar(nombre)}</span>`).join("")
      : '<em class="tenue">nadie espera</em>';
    return `<span class="fila-titulo" title="La fila no es parte de la información de las impresoras: es la lista de quienes esperan una impresora libre, en orden de llegada (la variable de condición). Esperar el candado es otra cosa y se muestra aparte">🧍 Fila de turnos</span> ${contenido}`;
  }
  if (!est.mirando.length) return "";
  return `<span class="fila-titulo">🔁 Sin fila</span> <span>${escapar(lista(est.mirando))} ` +
    `vuelve${est.mirando.length > 1 ? "n" : ""} a preguntar cada ${cfg.reintento_ms} ms</span>`;
}

const ESTADOS_PERSONA = {
  pide: ["🙋", "Quiere imprimir"],
  candado: ["⏳", "Esperando el candado"],
  porRevisar: ["🙋", "Va a revisar la información"],
  fila: ["🧍", "En la fila"],
  mira: ["🔁", "Vuelve a preguntar"],
  revisa: ["👀", "Revisando la información"],
  tiene: ["🖨️", "Tiene"],
  imprime: ["🖨️", "Imprimiendo"],
  devuelve: ["↩️", "Devolviendo la impresora"],
  listo: ["✅", "Listo: ya imprimió"],
  rindio: ["😞", "Se rindió sin imprimir"],
};

// Página que se está imprimiendo (misma fórmula en la tarjeta, la escena y el impreso).
function paginaActual(p) {
  return Math.min(p.datos.paginas, Math.floor(p.progreso * p.datos.paginas) + 1);
}

// Estado de una persona en palabras (tarjeta, etiqueta 3D e impreso).
function textoEstadoPersona(p) {
  const [, base] = ESTADOS_PERSONA[p.estado];
  let texto = base;
  if (p.estado === "fila") texto += ` (puesto ${p.posicion})`;
  if (p.estado === "mira") texto += ` (${plural(p.intentos, "vez", "veces")})`;
  if (p.estado === "tiene") texto = `Tiene ${p.impresora}`;
  if (p.estado === "imprime") {
    texto = `Imprimiendo página ${paginaActual(p)} de ${p.datos.paginas}` +
      (p.impresora && p.impresora !== "una impresora" ? ` en ${p.impresora}` : "");
  }
  return texto;
}

function htmlPersona(nombre, p, enConflicto, esActual) {
  const [icono] = ESTADOS_PERSONA[p.estado];
  const texto = textoEstadoPersona(p);
  const barra = p.estado === "imprime"
    ? `<span class="barra" aria-hidden="true"><span style="width:${Math.round(p.progreso * 100)}%"></span></span>` : "";
  const extra = p.datos.previo
    ? `ya imprimía · ${plural(p.datos.paginas, "página", "páginas")}`
    : plural(p.datos.paginas, "página", "páginas");
  return `<div class="persona estado-${p.estado}${enConflicto ? " conflicto" : ""}${esActual ? " activa" : ""}" data-persona="${escapar(nombre)}">
    <span class="avatar ${claseColor(p.hilo)}">${escapar(nombre.charAt(0))}</span>
    <span class="persona-datos">
      <strong>${escapar(nombre)}</strong>
      <span class="tenue pequeno">${escapar(p.hilo)} · ${escapar(extra)}</span>
    </span>
    <span class="persona-estado">${icono} ${escapar(texto)}${enConflicto ? " ⚠️" : ""}</span>
    ${barra}
  </div>`;
}

const TITULOS_FALLO = {
  carrera: "⚠️ Condición de carrera: dos personas cambiaron la información a la vez",
  mezclados: "⚠️ Dos personas usaron la misma impresora a la vez",
  estado_final: "⚠️ Se perdió una actualización: el recurso no volvió a su estado inicial",
  liberacion: "⚠️ Se devolvió una impresora que ya no era suya",
  orden: "⚠️ Sin fila no hay turnos: no se respetó el orden de llegada",
  sin_imprimir: "⚠️ Alguien se quedó sin imprimir",
};

function tituloVeredicto(r) {
  if (r.correcto) return r.mutex ? "✅ Todas imprimieron, por turnos y en orden" : "✅ Esta vez salió bien, pero fue casualidad";
  const motivos = r.resumen.motivos || [];
  if (motivos[0] === "carrera" && motivos.includes("mezclados")) {
    return "⚠️ Condición de carrera: dos personas usaron la misma impresora a la vez";
  }
  return TITULOS_FALLO[motivos[0]] || "⚠️ Algo salió mal";
}

// Explicación del veredicto, compuesta a partir de lo que realmente pasó (resumen y choques).
function explicacion(r, cfg) {
  const res = r.resumen;
  const motivos = res.motivos || [];
  const pedro = r.personas.find((p) => p.previo);
  const notaPedro = pedro && pedro.imprimio
    ? ` ${pedro.nombre}, que ya imprimía en ${pedro.impresora}, terminó sus páginas y también la devolvió.` : "";
  if (r.correcto && r.mutex) {
    return `Las ${res.total} personas imprimieron.${notaPedro} El candado hizo que revisaran y actualizaran la información por turnos, ` +
      "y quien no encontró impresora se puso en la fila y fue avisada cuando alguien devolvió la suya. " +
      "Nunca hubo dos personas en la misma impresora, se respetó el orden de llegada y al final todas las impresoras quedaron libres. " +
      "Esto es el mutex + la variable de condición (threading.Condition) + la fila FIFO: un semáforo con turnos.";
  }
  if (r.correcto) {
    const consejo = r.estadistica.repeticiones > 1
      ? " Fíjate en cuántas repeticiones salió mal."
      : " Repite la simulación varias veces o sube el tiempo entre revisar y actualizar a 10 ms en Opciones avanzadas.";
    return "Esta vez no hubo error, pero fue casualidad: las personas no revisaron exactamente al mismo tiempo. " +
      "Sin candado nada lo garantiza." + consejo;
  }
  const frases = [];
  const tipos = (r.choques || []).map((c) => c.tipo);
  if (motivos.includes("carrera")) {
    const partes = [];
    if (tipos.includes("asignar/asignar")) {
      partes.push(r.tipo === "basico"
        ? "varias personas revisaron el contador antes de que otra lo actualizara y todas se quedaron con una impresora"
        : "varias personas vieron la misma impresora libre y cada una anotó su nombre encima del de la otra");
    }
    if (tipos.includes("liberar/liberar")) partes.push("dos personas devolvieron su impresora a la vez y solo contó una de las dos devoluciones");
    if (tipos.includes("asignar/liberar") || tipos.includes("liberar/asignar")) {
      partes.push("alguien tomó una impresora mientras otra persona la estaba devolviendo y uno de los dos cambios se perdió");
    }
    frases.push(mayuscula(partes.join("; ")) + ".");
  }
  if (res.documentos_mezclados) frases.push("Imprimieron a la vez en la misma impresora: sus documentos se mezclaron.");
  if (!res.estado_final_correcto) {
    frases.push(r.tipo === "basico"
      ? `El contador quedó en ${r.estado_final} en vez de ${r.estado_inicial}.`
      : "Alguna impresora quedó a nombre de alguien que ya terminó.");
  }
  if (motivos.includes("liberacion")) frases.push("Al devolver, alguien borró un nombre que ya no era el suyo.");
  if (motivos.includes("orden")) {
    frases.push("Sin candado no hay fila: cuando alguien devuelve una impresora se la queda quien pregunta en el momento justo, " +
      "no quien lleva más tiempo esperando.");
  }
  if (motivos.includes("sin_imprimir")) {
    frases.push(`Alguien agotó el tiempo máximo de espera de la simulación (${cfg.tiempo_limite_s} s) y se fue sin imprimir.`);
  }
  if (motivos.includes("carrera") && !res.documentos_mezclados && res.estado_final_correcto && !motivos.includes("liberacion")) {
    frases.push("Esta vez los cambios perdidos se compensaron por casualidad, pero el resultado dependió del orden en que corrieron los hilos.");
  }
  return frases.join(" ") || "La información compartida quedó inconsistente: revisa la lista de problemas.";
}

function htmlVeredicto(r, cfg, opciones) {
  const sinAcciones = Boolean(opciones && opciones.sinAcciones);
  const est = r.estadistica;
  const res = r.resumen;
  const orden = r.personas.filter((p) => p.t_obtiene !== null && !p.previo)
    .sort((a, b) => a.t_obtiene - b.t_obtiene).map((p) => p.nombre);
  const pedro = r.personas.find((p) => p.previo);
  const notaPedro = pedro && pedro.imprimio
    ? `; ${pedro.nombre} terminó sus ${plural(pedro.paginas, "página", "páginas")} y devolvió ${pedro.impresora}` : "";
  const todas = res.imprimieron === res.total;
  const secuencia = orden.length ? ` (${orden.join(" → ")})` : "";
  // Lista de verificación: [cumplido, texto si se cumple, texto si no]
  const criterios = [
    [todas, `Las ${res.total} personas imprimieron${secuencia}${notaPedro}`,
      `Solo imprimieron ${res.imprimieron} de ${res.total}${secuencia}${notaPedro}`],
    [!res.documentos_mezclados,
      r.tipo === "basico" ? "Nunca hubo más personas imprimiendo que impresoras" : "Nunca hubo más de 1 persona en la misma impresora",
      r.tipo === "basico"
        ? `Hubo ${res.max_simultaneos} personas imprimiendo a la vez con ${cfg.impresoras_libres === 1 ? "una sola impresora" : `solo ${cfg.impresoras_libres} impresoras`}`
        : `Hubo ${res.max_simultaneos} personas a la vez en la misma impresora`],
    [res.orden_respetado, "Se respetó el orden de llegada", "No se respetó el orden de llegada"],
    [res.estado_final_correcto,
      r.tipo === "basico" ? `Al final el contador volvió a ${r.estado_inicial}` : "Al final todas las impresoras quedaron libres",
      r.tipo === "basico" ? `Al final el contador quedó en ${r.estado_final} en vez de ${r.estado_inicial}` : "Al final quedaron impresoras a nombre de alguien"],
    [res.choques === 0, "Nadie cambió la información a la vez que otra persona",
      `Dos personas cambiaron la información a la vez (${plural(res.choques, "vez", "veces")})`],
  ];
  const items = criterios.map(([ok, bien, mal]) => [ok, `${ok ? "✓" : "✗"} ${ok ? bien : mal}`]);
  const repeticion = est.repeticiones > 1
    ? `<p class="repeticiones">🔁 Repetimos esta simulación <strong>${est.repeticiones} veces</strong>: ` +
      `salió mal <strong>${est.inconsistentes}</strong> ${est.inconsistentes === 1 ? "vez" : "veces"}` +
      (est.con_documentos_mezclados ? ` (documentos mezclados en ${est.con_documentos_mezclados})` : "") + ".</p>"
    : "";
  const problemas = r.problemas.length
    ? `<ul class="problemas">${r.problemas.map((p) => `<li>${escapar(p.texto)}</li>`).join("")}</ul>` : "";
  const sugerencia = r.mutex
    ? `<button type="button" class="boton-secundario" data-probar="sin">🔓 Probar lo mismo sin candado</button>`
    : `<button type="button" class="boton-principal" data-probar="mutex">🔒 Probar lo mismo con candado y fila</button>`;
  return `<div class="veredicto ${r.correcto ? "ok" : "mal"}">
      <h3>${escapar(tituloVeredicto(r))}</h3>
      <p>${escapar(explicacion(r, cfg))}</p>
      <ul class="resumen">${items.map(([ok, texto]) => `<li class="${ok ? "ok" : "mal"}">${escapar(texto)}</li>`).join("")}</ul>
      ${problemas}
      ${repeticion}
      ${sinAcciones ? "" : `<div class="acciones">${sugerencia}
        <button type="button" class="boton-secundario" data-probar="comparar">Comparar las 4 combinaciones</button>
      </div>`}
    </div>`;
}

function conectarVeredicto() {
  seccionResultado.querySelectorAll("[data-probar]").forEach((boton) => {
    boton.addEventListener("click", () => {
      const destino = boton.dataset.probar;
      if (destino === "comparar") { comparar(); return; }
      formulario.querySelector(`input[name="mutex"][value="${destino}"]`).checked = true;
      emitirConfiguracion("mutex");
      simular();
    });
  });
}

function conectarControles() {
  // Paso 4: la impresión coreografiada puede tomar el control (cancela el evento);
  // si nadie lo hace, se imprime la página con las reglas mínimas de @media print.
  seccionResultado.querySelector("[data-imprimir]").addEventListener("click", () => {
    detener();
    const seguir = emitir("app:imprimir", Object.assign(estadoReproductor(), { datosComparacion: datosComparacion() }), true);
    if (seguir) window.print();
  });
  // El capítulo técnico pide todo el ancho: la escena suelta su columna.
  seccionResultado.querySelector("details.tecnico").addEventListener("toggle", (evento) => {
    emitir("escena:tecnico", { abierto: evento.target.open, hueco: seccionResultado.querySelector(".escena3d-hueco") });
  });
  seccionResultado.querySelectorAll("[data-accion]").forEach((boton) => {
    boton.addEventListener("click", () => {
      const accion = boton.dataset.accion;
      if (accion === "play") { reproductor.temporizador ? detener() : reproducir(); return; }
      detener();
      const ultimo = reproductor.pasos.length - 1;
      if (accion === "inicio") reproductor.i = 0;
      if (accion === "anterior") reproductor.i = Math.max(0, reproductor.i - 1);
      if (accion === "siguiente") reproductor.i = Math.min(ultimo, reproductor.i + 1);
      if (accion === "final") reproductor.i = ultimo;
      dibujar();
    });
  });
  const selector = seccionResultado.querySelector("[data-velocidad]");
  selector.value = String(reproductor.factorVelocidad);
  selector.addEventListener("change", () => {
    reproductor.factorVelocidad = Number(selector.value) || 1;
    if (reproductor.temporizador) { clearInterval(reproductor.temporizador); programarAvance(); }
  });
}

function programarAvance() {
  reproductor.temporizador = setInterval(() => {
    reproductor.i++;
    if (reproductor.i >= reproductor.pasos.length - 1) {
      reproductor.i = reproductor.pasos.length - 1;
      detener();
    }
    dibujar();
  }, velocidadPaso());
}

function reproducir() {
  if (reproductor.i >= reproductor.pasos.length - 1) reproductor.i = 0;
  programarAvance();
  dibujar();
}

function detener() {
  clearInterval(reproductor.temporizador);
  reproductor.temporizador = null;
  if (reproductor.r) dibujar();
}

// ============================================================
//  Detalle técnico (línea de tiempo y tabla de hilos)
// ============================================================

// Operación real que el hilo pidió al recurso y la fase que representa el evento.
function operacionYFase(r, e) {
  const d = e.detalle;
  switch (e.operacion) {
    case "asignar":
      return [`asignar("${e.usuario}")`, `consulta y actualización${d.numero_intento > 1 ? ` (intento ${d.numero_intento})` : ""}`];
    case "reintentar":
      return [`asignar("${e.usuario}") ×${d.intentos_fallidos}`, "consultas sin éxito (espera activa)"];
    case "esperar":
      return [`asignar("${e.usuario}")`, `espera en la fila (puesto ${d.posicion})${d.rindio ? ", se rindió" : ""}`];
    case "imprimir":
      return [`imprimir(${plural(e.resultado, "página", "páginas")})`, "no toca el recurso compartido"];
    case "liberar":
      return [r.tipo === "basico" ? `liberar("${e.usuario}")` : `liberar("${e.usuario}", "${d.impresora}")`, "consulta y actualización"];
    default:
      return [e.operacion, ""];
  }
}

// Fila de turnos en el instante t, reconstruida a partir de los eventos "esperar".
function filaEn(r, t) {
  return r.eventos
    .filter((e) => e.operacion === "esperar" && e.t_inicio <= t && t < e.t_fin)
    .sort((a, b) => a.t_inicio - b.t_inicio)
    .map((e) => e.usuario);
}

function htmlDetalleTecnico(r) {
  const personas = r.personas.slice().sort((a, b) => numeroHilo(a.hilo) - numeroHilo(b.hilo));
  const fin = Math.max(0.001, ...r.eventos.map((e) => e.t_fin)) * 1.04;
  const pos = (t) => ((t / fin) * 100).toFixed(2) + "%";
  const ancho = (a, b, minimo) => Math.max(((b - a) / fin) * 100, minimo || 0).toFixed(2) + "%";

  const lineas = personas.map((p) => {
    const propios = r.eventos.filter((e) => e.usuario === p.nombre);
    const bloques = [];
    if (p.t_solicitud !== null) {
      const hastaRevisa = p.t_revisa !== null ? p.t_revisa : (propios.length ? Math.max(...propios.map((e) => e.t_fin)) : fin);
      if (hastaRevisa - p.t_solicitud > 0.3) {
        bloques.push(`<div class="lt-espera" style="left:${pos(p.t_solicitud)};width:${ancho(p.t_solicitud, hastaRevisa)}"
             title="Esperando (candado o fila): ${ms(hastaRevisa - p.t_solicitud)}"></div>`);
      }
    }
    const impresion = propios.find((e) => e.operacion === "imprimir");
    const devolucion = propios.find((e) => e.operacion === "liberar");
    if (r.mutex && impresion && devolucion && devolucion.t_inicio - impresion.t_fin > 0.3) {
      bloques.push(`<div class="lt-espera" style="left:${pos(impresion.t_fin)};width:${ancho(impresion.t_fin, devolucion.t_inicio)}"
             title="Esperando el candado para devolver: ${ms(devolucion.t_inicio - impresion.t_fin)}"></div>`);
    }
    for (const e of propios) {
      if (e.operacion === "asignar" || e.operacion === "liberar") {
        bloques.push(`<div class="lt-sc ${claseColor(p.hilo)}" style="left:${pos(e.t_inicio)};width:${ancho(e.t_inicio, e.t_fin, 0.4)}"
             title="Sección crítica (${e.operacion}): ${ms(e.t_inicio)} → ${ms(e.t_fin)}"></div>`);
      } else if (e.operacion === "imprimir") {
        bloques.push(`<div class="lt-imp ${claseColor(p.hilo)}" style="left:${pos(e.t_inicio)};width:${ancho(e.t_inicio, e.t_fin)}"
             title="Imprimiendo ${plural(e.resultado, "página", "páginas")}: ${ms(e.t_inicio)} → ${ms(e.t_fin)}"></div>`);
      }
    }
    return `<div class="lt-fila">
      <span class="lt-etiqueta"><span class="punto ${claseColor(p.hilo)}"></span>${escapar(p.hilo)} · ${escapar(p.nombre)}</span>
      <div class="lt-pista">${bloques.join("")}</div>
    </div>`;
  }).join("");

  const columnaFila = r.mutex ? "<th>Fila de turnos</th>" : "";
  const filas = r.eventos.map((e, i) => {
    const [operacion, fase] = operacionYFase(r, e);
    const modifica = e.operacion === "asignar" || e.operacion === "liberar";
    const celdaFila = r.mutex
      ? `<td class="pequeno">${(() => { const f = filaEn(r, e.t_inicio); return f.length ? escapar(f.join(" → ")) : '<span class="tenue">—</span>'; })()}</td>`
      : "";
    return `<tr class="op-${e.operacion}">
      <td class="tenue">${i + 1}</td>
      <td><span class="punto ${claseColor(e.hilo)}"></span><strong>${escapar(e.hilo)}</strong>
          <div class="tenue pequeno">${escapar(e.usuario)} · id ${e.id_hilo}</div></td>
      <td><code>${escapar(operacion)}</code><div class="tenue pequeno">${escapar(fase)}</div></td>
      <td>${e.operacion === "imprimir" ? '<span class="tenue">sin cambios</span>' : htmlEstado(r.tipo, e.antes)}</td>
      <td class="${e.exito ? "res-ok" : "res-no"}">${escapar(e.resultado_texto)}</td>
      <td>${e.operacion === "imprimir" ? '<span class="tenue">sin cambios</span>' : htmlEstado(r.tipo, e.despues, modifica ? e.antes : undefined)}${e.operacion === "esperar" ? `<div class="tenue pequeno">al salir de la fila (t = ${ms(e.t_fin)})</div>` : ""}</td>
      ${celdaFila}
      <td class="tenue pequeno tiempo">${ms(e.t_inicio)} → ${ms(e.t_fin)}</td>
    </tr>`;
  }).join("");

  return `
    <h4>Línea de tiempo de los hilos</h4>
    ${lineas}
    <div class="lt-eje"><span>0 ms</span><span>${ms(fin)}</span></div>
    <p class="lt-leyenda">
      <span class="muestra sc"></span> en la sección crítica (revisa → actualiza)
      <span class="muestra imp"></span> imprimiendo
      <span class="muestra espera"></span> esperando (fila, candado o preguntando)
    </p>

    <h4>Ejecución de los hilos</h4>
    <div class="tabla-desplazable">
      <table class="tabla eventos">
        <thead><tr>
          <th title="Orden en el tiempo (inicio de cada operación)">#</th>
          <th>Hilo</th>
          <th>Operación solicitada</th>
          <th>Estado antes</th>
          <th>Resultado</th>
          <th>Estado después</th>
          ${columnaFila}
          <th>Tiempo</th>
        </tr></thead>
        <tbody>${filas}</tbody>
      </table>
    </div>

    <h4>Estado final del recurso compartido</h4>
    <div class="transicion">
      <div><span class="tenue pequeno">Inicial</span>${htmlEstado(r.tipo, r.estado_inicial)}</div>
      <span class="flecha" aria-hidden="true">→</span>
      <div><span class="tenue pequeno">Final</span>${htmlEstado(r.tipo, r.estado_final, r.resumen.estado_final_correcto ? undefined : r.estado_inicial)}</div>
    </div>`;
}

// ============================================================
//  Acciones principales
// ============================================================

async function simular() {
  const clave = claveSeleccionada();
  const datos = await pedirSimulacion([clave], botonSimular, "Simulando…");
  if (!datos) return;
  seccionComparacion.hidden = true;
  cargarEnReproductor(datos.resultados[0], datos.configuracion);
  seccionResultado.scrollIntoView({ behavior: DESPLAZAMIENTO, block: "start" });
}

let ultimaComparacion = null;

// La comparación visible, si la hay (para el pliego impreso).
function datosComparacion() {
  return seccionComparacion.hidden ? null : ultimaComparacion;
}

async function comparar() {
  const datos = await pedirSimulacion(Object.keys(TITULOS), botonComparar, "Comparando…");
  if (!datos) return;
  detener();
  ultimaComparacion = datos;
  seccionResultado.hidden = true;
  seccionComparacion.hidden = false;
  seccionComparacion.innerHTML = htmlComparacion(datos);
  seccionComparacion.querySelectorAll("[data-ver]").forEach((boton) => {
    boton.addEventListener("click", () => {
      const r = datos.resultados.find((x) => x.clave === boton.dataset.ver);
      const [tipo, mutex] = r.clave.split("_");
      formulario.querySelector(`input[name="tipo"][value="${tipo}"]`).checked = true;
      formulario.querySelector(`input[name="mutex"][value="${mutex}"]`).checked = true;
      emitirConfiguracion("ver");
      cargarEnReproductor(r, datos.configuracion);
      seccionResultado.scrollIntoView({ behavior: DESPLAZAMIENTO, block: "start" });
    });
  });
  emitir("escena:comparar", { datos });
  seccionComparacion.scrollIntoView({ behavior: DESPLAZAMIENTO, block: "start" });
}

function htmlComparacion(datos) {
  const porClave = Object.fromEntries(datos.resultados.map((r) => [r.clave, r]));
  const cfg = datos.configuracion;

  const celda = (clave) => {
    const r = porClave[clave];
    const est = r.estadistica;
    const bien = est.inconsistentes === 0;
    const detalles = [];
    if (est.con_carrera) detalles.push(`condición de carrera en ${est.con_carrera}`);
    if (est.con_documentos_mezclados) detalles.push(`documentos mezclados en ${est.con_documentos_mezclados}`);
    if (est.con_orden_roto) detalles.push(`orden de llegada roto en ${est.con_orden_roto}`);
    if (est.con_estado_final_incorrecto) detalles.push(`estado final incorrecto en ${est.con_estado_final_incorrecto}`);
    if (est.con_personas_sin_imprimir) detalles.push(`alguien sin imprimir en ${est.con_personas_sin_imprimir}`);
    return `<div class="celda ${bien ? "ok" : "mal"}">
      <span class="celda-icono" aria-hidden="true">${bien ? "✅" : "⚠️"}</span>
      <strong>${bien ? "Funciona bien" : "Falla"}</strong>
      <span class="pequeno">Salió mal ${est.inconsistentes} de ${plural(est.repeticiones, "vez", "veces")}</span>
      <span class="pequeno tenue">${bien
        ? "Todas imprimieron por turnos y en orden; impresoras libres al final"
        : escapar(detalles.join(" · "))}</span>
      <button type="button" class="boton-secundario" data-ver="${clave}">Ver paso a paso</button>
    </div>`;
  };

  const sinFalla = porClave.basico_sin.estadistica.inconsistentes + porClave.complejo_sin.estadistica.inconsistentes;
  const conFalla = porClave.basico_mutex.estadistica.inconsistentes + porClave.complejo_mutex.estadistica.inconsistentes;
  let conclusion = "Compara las columnas: el candado y la fila son lo que marca la diferencia.";
  if (sinFalla > 0 && conFalla === 0) {
    conclusion = "Sin candado el programa falla, sin importar cómo guarde la información: hay personas imprimiendo a la vez " +
      "en la misma impresora, se pierden actualizaciones y nadie garantiza el turno. Con candado y fila " +
      "funciona siempre: cada persona espera su turno, imprime y devuelve la impresora.";
  } else if (sinFalla === 0) {
    conclusion = "Con esta configuración no apareció el error. Prueba subir el tiempo entre revisar y actualizar " +
      "en Opciones avanzadas (por ejemplo, 10 ms).";
  }

  return `
    <p class="sobretitulo">Comparación</p>
    <h2>Las 4 combinaciones</h2>
    <p class="tenue pequeno">${plural(cfg.usuarios, "persona", "personas")} · ${plural(cfg.impresoras_libres, "impresora libre", "impresoras libres")} ·
      cada combinación se repitió ${plural(cfg.repeticiones, "vez", "veces")}</p>
    <div class="matriz">
      <div></div>
      <div class="matriz-cabecera">🔓 Sin candado</div>
      <div class="matriz-cabecera">🔒 Con candado y fila (semáforo con turnos)</div>
      <div class="matriz-fila">🔢 Contador</div>
      ${celda("basico_sin")}
      ${celda("basico_mutex")}
      <div class="matriz-fila">📋 Lista con nombres</div>
      ${celda("complejo_sin")}
      ${celda("complejo_mutex")}
    </div>
    <p class="conclusion">💡 ${escapar(conclusion)}</p>`;
}

formulario.addEventListener("submit", (evento) => {
  evento.preventDefault();
  simular();
});
botonComparar.addEventListener("click", comparar);

actualizarContadores();

// ============================================================
//  API para los módulos de la escena 3D y del pliego impreso
// ============================================================

// Las mismas funciones que dibujan la página construyen el documento impreso:
// lo que se ve es lo que sale del PDF.
window.appImpresoras = Object.freeze({
  TITULOS, ESTADOS_PERSONA, COLORES_HILO,
  escapar, numeroHilo, claseColor, lista, ms, plural, mayuscula, describir, hayLibres,
  construirPasos, estadoEnPaso, textoEstadoPersona, paginaActual,
  htmlRecurso, htmlFila, htmlPersona, htmlVeredicto, htmlDetalleTecnico, htmlEstado,
  tituloVeredicto, explicacion, operacionYFase, filaEn,
  configuracionActual, estadoReproductor, datosComparacion,
  detener, dibujar,
  irAlPaso(i) {
    if (!reproductor.r) return;
    detener();
    reproductor.i = Math.max(0, Math.min(reproductor.pasos.length - 1, i));
    dibujar();
  },
});

// Apretón de manos: cuando un módulo arranca (después que este script),
// pide la configuración actual y, si ya hay una simulación cargada, también esa.
document.addEventListener("escena:lista", () => {
  emitirConfiguracion("inicio");
  if (reproductor.r) { emitirCarga(); dibujar(); }
});
