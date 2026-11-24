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
const valores = { usuarios: 2, impresoras_libres: 1 };
const COLORES_HILO = 8;
const VELOCIDAD_MS = 1600;

const TITULOS = {
  basico_sin: "Contador · sin candado",
  basico_mutex: "Contador · con candado",
  complejo_sin: "Lista con nombres · sin candado",
  complejo_mutex: "Lista con nombres · con candado",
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
  return parseInt(nombreHilo.split("-")[1], 10) || 1;
}

function claseColor(nombreHilo) {
  return "hilo-c" + ((numeroHilo(nombreHilo) - 1) % COLORES_HILO);
}

function mayuscula(texto) {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function lista(nombres) {
  if (nombres.length <= 1) return nombres.join("");
  return nombres.slice(0, -1).join(", ") + " y " + nombres[nombres.length - 1];
}

function ms(valor) {
  return valor.toFixed(valor < 10 ? 2 : 1) + " ms";
}

// Describe el estado del recurso en palabras.
function describir(tipo, estado) {
  if (tipo === "basico") {
    if (estado <= 0) return "no hay impresoras libres";
    return estado === 1 ? "hay 1 impresora libre" : `hay ${estado} impresoras libres`;
  }
  const libres = Object.keys(estado).filter((k) => estado[k] === null);
  if (libres.length === 0) return "todas las impresoras están ocupadas";
  if (libres.length === 1) return `${libres[0]} está libre`;
  return `están libres ${lista(libres)}`;
}

// Estado del recurso como fichas (para la vista técnica).
function htmlEstado(tipo, estado, anterior) {
  if (tipo === "basico") {
    const cambio = anterior !== undefined && anterior !== estado;
    return `<span class="estado-basico${cambio ? " cambio" : ""}">` +
           `<strong>${estado}</strong> libre${estado === 1 ? "" : "s"}</span>`;
  }
  const fichas = Object.entries(estado).map(([imp, usr]) => {
    const cambio = anterior !== undefined && anterior[imp] !== usr;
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
  return {
    versiones,
    usuarios: valores.usuarios,
    impresoras_libres: valores.impresoras_libres,
    pausa_ms: Number(fd.get("pausa_ms")),
    repeticiones: Number(fd.get("repeticiones")),
  };
}

async function pedirSimulacion(versiones, boton, textoCargando) {
  cajaError.hidden = true;
  const textoOriginal = boton.textContent;
  boton.disabled = true;
  boton.textContent = textoCargando;
  try {
    const respuesta = await fetch("/api/simular", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(configuracion(versiones)),
    });
    const datos = await respuesta.json();
    if (!respuesta.ok) throw new Error(datos.error || "No se pudo ejecutar la simulación.");
    return datos;
  } catch (error) {
    cajaError.textContent = error.message;
    cajaError.hidden = false;
    return null;
  } finally {
    boton.disabled = false;
    boton.textContent = textoOriginal;
  }
}

// ============================================================
//  Construcción de la historia paso a paso
// ============================================================

// Convierte la bitácora de los hilos en pasos narrados, ordenados en el tiempo.
function construirPasos(r) {
  const pasos = [];
  const n = r.eventos.length;
  let inicio = `${n} personas mandan a imprimir al mismo tiempo. Al empezar, ${describir(r.tipo, r.estado_inicial)}`;
  if (r.tipo === "complejo") inicio += " (IMP-1 ya la está usando Pedro)";
  pasos.push({ tipo: "inicio", t: -1, texto: inicio + "." });

  for (const e of r.eventos) {
    const quien = e.usuario;
    if (r.mutex && e.espera_ms > 0.5) {
      pasos.push({ tipo: "espera", t: e.t_solicitud, e,
        texto: `${quien} quiere revisar las impresoras, pero el candado está ocupado: espera su turno.` });
    }
    const candado = r.mutex ? " toma el candado 🔒 y" : "";
    if (e.resultado) {
      pasos.push({ tipo: "revisa", t: e.t_inicio, e,
        texto: `${quien}${candado} revisa la información: ${describir(r.tipo, e.antes)}.` });
      const que = r.tipo === "basico" ? "una impresora" : e.resultado;
      const cambio = r.tipo === "basico"
        ? `resta 1 al contador, que queda en ${e.despues}`
        : `anota su nombre junto a ${e.resultado}`;
      pasos.push({ tipo: "toma", t: e.t_fin, e,
        texto: `${quien} se queda con ${que} y ${cambio}.` + (r.mutex ? " Suelta el candado 🔓." : "") });
    } else {
      pasos.push({ tipo: "sin", t: e.t_inicio, e,
        texto: `${quien}${candado} revisa la información: ${describir(r.tipo, e.antes)}. ` +
               "No hay impresora para esta persona: debe esperar." + (r.mutex ? " Suelta el candado 🔓." : "") });
    }
  }

  pasos.sort((a, b) => a.t - b.t);

  // Detecta la condición de carrera: alguien revisa mientras otro
  // ya revisó pero todavía no actualizó la información.
  const revisando = [];
  for (const p of pasos) {
    if (p.tipo === "revisa" || p.tipo === "sin") {
      if (revisando.length && !r.mutex) {
        p.alerta = `${p.e.usuario} revisó antes de que ${lista(revisando)} ` +
          `actualizara${revisando.length > 1 ? "n" : ""} la información, así que vio lo mismo. ` +
          "¡Aquí ocurre la condición de carrera!";
      }
      if (p.tipo === "revisa") revisando.push(p.e.usuario);
    } else if (p.tipo === "toma") {
      revisando.splice(revisando.indexOf(p.e.usuario), 1);
    }
  }

  pasos.push({ tipo: "final", t: Infinity, texto: "Fin de la simulación." });
  return pasos;
}

// Calcula cómo están el recurso, las personas y el candado tras el paso i.
function estadoEnPaso(r, pasos, i) {
  let recurso = r.estado_inicial;
  let candado = null;
  const personas = {};
  for (const e of r.eventos.slice().sort((a, b) => numeroHilo(a.hilo) - numeroHilo(b.hilo))) {
    personas[e.usuario] = { hilo: e.hilo, estado: "pide", impresora: null };
  }
  for (let k = 0; k <= i; k++) {
    const p = pasos[k];
    if (!p.e) continue;
    const persona = personas[p.e.usuario];
    if (p.tipo === "espera") persona.estado = "espera";
    if (p.tipo === "revisa") { persona.estado = "revisa"; candado = r.mutex ? p.e.usuario : null; }
    if (p.tipo === "toma") {
      persona.estado = "tiene";
      persona.impresora = r.tipo === "basico" ? "una impresora" : p.e.resultado;
      recurso = p.e.despues;
      candado = null;
    }
    if (p.tipo === "sin") { persona.estado = "sin"; recurso = p.e.despues; candado = null; }
  }

  // Al final se marcan las personas afectadas por el error.
  const conflicto = new Set();
  if (pasos[i].tipo === "final" && !r.correcto) {
    const conImpresora = Object.entries(personas).filter(([, p]) => p.estado === "tiene");
    if (r.tipo === "complejo") {
      const porImpresora = {};
      conImpresora.forEach(([nombre, p]) => (porImpresora[p.impresora] ||= []).push(nombre));
      Object.values(porImpresora).filter((g) => g.length > 1).flat().forEach((n) => conflicto.add(n));
    } else {
      conImpresora.forEach(([nombre]) => conflicto.add(nombre));
    }
  }
  return { recurso, candado, personas, conflicto };
}

// ============================================================
//  Reproductor
// ============================================================

const reproductor = { r: null, pasos: [], i: 0, temporizador: null };

function cargarEnReproductor(r) {
  detener();
  reproductor.r = r;
  reproductor.pasos = construirPasos(r);
  reproductor.i = 0;
  seccionResultado.hidden = false;
  seccionResultado.innerHTML = htmlReproductorBase(r);
  conectarControles();
  dibujar();
  reproducir();
}

function htmlReproductorBase(r) {
  return `
    <div class="resultado-cabecera">
      <div>
        <p class="sobretitulo">Simulación</p>
        <h2>${escapar(TITULOS[r.clave])}</h2>
        <p class="tenue pequeno">${escapar(r.titulo)} · ${r.eventos.length} hilos</p>
      </div>
      <div class="controles" role="group" aria-label="Controles de la reproducción">
        <button type="button" data-accion="inicio">⏮ Inicio</button>
        <button type="button" data-accion="anterior">◀ Anterior</button>
        <button type="button" data-accion="play" class="boton-play">▶ Reproducir</button>
        <button type="button" data-accion="siguiente">Siguiente ▶</button>
        <button type="button" data-accion="final">Final ⏭</button>
      </div>
    </div>
    <div class="progreso"><div class="progreso-barra"></div></div>
    <p class="progreso-texto tenue pequeno"></p>

    <div class="escenario">
      <div class="escenario-recurso">
        <h3>Información compartida <span class="tenue pequeno">(recurso compartido)</span></h3>
        <div class="recurso"></div>
        ${r.mutex ? '<div class="candado"></div>' : ""}
      </div>
      <div class="escenario-personas">
        <h3>Personas <span class="tenue pequeno">(hilos)</span></h3>
        <div class="personas"></div>
      </div>
    </div>

    <h3 class="titulo-narracion">¿Qué está pasando?</h3>
    <ol class="narracion"></ol>
    <div class="veredicto-contenedor"></div>

    <details class="tecnico">
      <summary>Ver detalle técnico de los hilos</summary>
      ${htmlDetalleTecnico(r)}
    </details>`;
}

function dibujar() {
  const { r, pasos, i } = reproductor;
  const paso = pasos[i];
  const est = estadoEnPaso(r, pasos, i);
  const $ = (sel) => seccionResultado.querySelector(sel);

  // Progreso
  $(".progreso-barra").style.width = ((i / (pasos.length - 1)) * 100) + "%";
  $(".progreso-texto").textContent = `Paso ${i + 1} de ${pasos.length}`;

  // Recurso compartido
  $(".recurso").innerHTML = htmlRecurso(r, est.recurso, est.conflicto, paso);

  // Candado
  if (r.mutex) {
    $(".candado").innerHTML = est.candado
      ? `🔒 Candado <strong>ocupado</strong> por ${escapar(est.candado)}`
      : "🔓 Candado <strong>libre</strong>";
    $(".candado").classList.toggle("ocupado", Boolean(est.candado));
  }

  // Personas
  $(".personas").innerHTML = Object.entries(est.personas).map(([nombre, p]) =>
    htmlPersona(nombre, p, est.conflicto.has(nombre), paso.e && paso.e.usuario === nombre)).join("");

  // Narración
  $(".narracion").innerHTML = pasos.slice(0, i + 1).map((p, k) => `
    <li class="${k === i ? "actual" : ""} paso-${p.tipo}">
      ${p.e ? `<span class="chip-hilo ${claseColor(p.e.hilo)}">${escapar(p.e.hilo)}</span>` : ""}
      <span>${escapar(p.texto)}</span>
      ${p.alerta ? `<div class="alerta">⚠️ ${escapar(p.alerta)}</div>` : ""}
    </li>`).join("");
  $(".narracion").scrollTop = $(".narracion").scrollHeight;

  // Veredicto (solo al final)
  $(".veredicto-contenedor").innerHTML = paso.tipo === "final" ? htmlVeredicto(r) : "";
  conectarVeredicto();

  // Botones
  const play = $('[data-accion="play"]');
  play.textContent = reproductor.temporizador ? "⏸ Pausar"
    : (i === pasos.length - 1 ? "↺ Repetir" : "▶ Reproducir");
  $('[data-accion="inicio"]').disabled = i === 0;
  $('[data-accion="anterior"]').disabled = i === 0;
  $('[data-accion="siguiente"]').disabled = i === pasos.length - 1;
  $('[data-accion="final"]').disabled = i === pasos.length - 1;
}

function htmlRecurso(r, estado, conflicto, paso) {
  const cambio = paso.e && (paso.tipo === "toma");
  if (r.tipo === "basico") {
    const iconos = estado > 0 ? "🖨️".repeat(Math.min(estado, 10)) : "—";
    return `<div class="contador-recurso${cambio ? " pulso" : ""}">
        <span class="contador-numero">${estado}</span>
        <span>impresora${estado === 1 ? "" : "s"} libre${estado === 1 ? "" : "s"}</span>
        <span class="iconos" aria-hidden="true">${iconos}</span>
      </div>
      <code class="codigo-estado">libres = ${estado}</code>`;
  }
  const filas = Object.entries(estado).map(([imp, usr]) => {
    const cambiada = cambio && paso.e.resultado === imp;
    // Al final, una impresora está en conflicto si se entregó a más de una persona.
    const enConflicto = conflicto.size > 0 &&
      r.eventos.filter((e) => e.resultado === imp).length > 1;
    return `<div class="impresora${usr === null ? " libre" : ""}${cambiada ? " pulso" : ""}${enConflicto ? " conflicto" : ""}">
      <span class="impresora-icono" aria-hidden="true">🖨️</span>
      <strong>${escapar(imp)}</strong>
      <span>${usr === null ? "libre" : "la tiene " + escapar(usr)}</span>
    </div>`;
  }).join("");
  return `<div class="impresoras">${filas}</div>`;
}

const ESTADOS_PERSONA = {
  pide: ["🙋", "Quiere imprimir"],
  espera: ["⏳", "Esperando el candado"],
  revisa: ["👀", "Revisando la información"],
  tiene: ["🖨️", ""],
  sin: ["✋", "Sin impresora, debe esperar"],
};

function htmlPersona(nombre, p, enConflicto, esActual) {
  const [icono, texto] = ESTADOS_PERSONA[p.estado];
  const descripcion = p.estado === "tiene" ? `Tiene ${p.impresora}` : texto;
  return `<div class="persona estado-${p.estado}${enConflicto ? " conflicto" : ""}${esActual ? " activa" : ""}">
    <span class="avatar ${claseColor(p.hilo)}">${escapar(nombre.charAt(0))}</span>
    <span class="persona-datos">
      <strong>${escapar(nombre)}</strong>
      <span class="tenue pequeno">${escapar(p.hilo)}</span>
    </span>
    <span class="persona-estado">${icono} ${escapar(descripcion)}${enConflicto ? " ⚠️" : ""}</span>
  </div>`;
}

function explicacion(r) {
  if (r.correcto && r.mutex) {
    return "El candado obligó a las personas a revisar y actualizar la información por turnos. " +
      "Quien llegó después ya vio la información actualizada, así que nadie recibió una impresora que no estaba libre.";
  }
  if (r.correcto) {
    return "Esta vez no hubo error porque, por casualidad, las personas no revisaron exactamente al mismo tiempo. " +
      "Sin candado el error puede aparecer en cualquier momento: fíjate en cuántas repeticiones falló.";
  }
  if (r.tipo === "basico") {
    return "Las personas revisaron el contador casi al mismo tiempo, antes de que alguien lo actualizara. " +
      "Todas vieron impresoras libres y todas se quedaron con una, así que se entregaron más impresoras " +
      "de las que había y el contador quedó con un valor incorrecto.";
  }
  return "Las personas revisaron la lista al mismo tiempo y vieron la misma impresora libre. " +
    "Cada una escribió su nombre encima del de la otra: en la lista solo quedó el último nombre, " +
    "pero todas creen que la impresora es suya.";
}

function htmlVeredicto(r) {
  const est = r.estadistica;
  const repeticion = est.repeticiones > 1
    ? `<p class="repeticiones">🔁 Repetimos esta simulación <strong>${est.repeticiones} veces</strong>: ` +
      `salió mal <strong>${est.inconsistentes}</strong> ${est.inconsistentes === 1 ? "vez" : "veces"}.</p>`
    : "";
  const problemas = r.problemas.length
    ? `<ul>${r.problemas.map((p) => `<li>${escapar(p)}</li>`).join("")}</ul>` : "";
  const sugerencia = r.mutex
    ? `<button type="button" class="boton-secundario" data-probar="sin">🔓 Probar lo mismo sin candado</button>`
    : `<button type="button" class="boton-principal" data-probar="mutex">🔒 Probar lo mismo con candado</button>`;
  return `<div class="veredicto ${r.correcto ? "ok" : "mal"}">
      <h3>${r.correcto ? "✅ Todo salió bien" : "⚠️ Algo salió mal: condición de carrera"}</h3>
      <p>${escapar(explicacion(r))}</p>
      ${problemas}
      ${repeticion}
      <div class="acciones">${sugerencia}
        <button type="button" class="boton-secundario" data-probar="comparar">Comparar las 4 combinaciones</button>
      </div>
    </div>`;
}

function conectarVeredicto() {
  seccionResultado.querySelectorAll("[data-probar]").forEach((boton) => {
    boton.addEventListener("click", () => {
      const destino = boton.dataset.probar;
      if (destino === "comparar") { comparar(); return; }
      formulario.querySelector(`input[name="mutex"][value="${destino}"]`).checked = true;
      simular();
    });
  });
}

function conectarControles() {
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
}

function reproducir() {
  if (reproductor.i >= reproductor.pasos.length - 1) reproductor.i = 0;
  reproductor.temporizador = setInterval(() => {
    reproductor.i++;
    if (reproductor.i >= reproductor.pasos.length - 1) {
      reproductor.i = reproductor.pasos.length - 1;
      detener();
    }
    dibujar();
  }, VELOCIDAD_MS);
  dibujar();
}

function detener() {
  clearInterval(reproductor.temporizador);
  reproductor.temporizador = null;
  if (reproductor.r) dibujar();
}

// ============================================================
//  Detalle técnico (tabla de hilos y línea de tiempo)
// ============================================================

function htmlDetalleTecnico(r) {
  const eventos = r.eventos.slice().sort((a, b) => numeroHilo(a.hilo) - numeroHilo(b.hilo));
  const fin = Math.max(0.001, ...eventos.map((e) => e.t_fin)) * 1.05;
  const pos = (t) => ((t / fin) * 100).toFixed(2) + "%";

  const lineas = eventos.map((e) => `<div class="lt-fila">
      <span class="lt-etiqueta"><span class="punto ${claseColor(e.hilo)}"></span>${escapar(e.hilo)} · ${escapar(e.usuario)}</span>
      <div class="lt-pista">
        <div class="lt-espera" style="left:${pos(e.t_solicitud)};width:${Math.max(((e.t_inicio - e.t_solicitud) / fin) * 100, 0).toFixed(2)}%"
             title="Esperando el mutex: ${ms(e.espera_ms)}"></div>
        <div class="lt-sc ${claseColor(e.hilo)}" style="left:${pos(e.t_inicio)};width:${Math.max(((e.t_fin - e.t_inicio) / fin) * 100, 0.4).toFixed(2)}%"
             title="Sección crítica: ${ms(e.t_inicio)} → ${ms(e.t_fin)}"></div>
      </div>
    </div>`).join("");

  const filas = r.eventos.map((e, i) => `<tr>
      <td class="tenue">${i + 1}</td>
      <td><span class="punto ${claseColor(e.hilo)}"></span><strong>${escapar(e.hilo)}</strong>
          <div class="tenue pequeno">${escapar(e.usuario)} · id ${e.id_hilo}</div></td>
      <td><code>${escapar(e.operacion)}("${escapar(e.usuario)}")</code></td>
      <td>${htmlEstado(r.tipo, e.antes)}</td>
      <td class="${e.resultado ? "res-ok" : "res-no"}">${escapar(e.resultado_texto)}</td>
      <td>${htmlEstado(r.tipo, e.despues, e.antes)}</td>
    </tr>`).join("");

  return `
    <h4>Línea de tiempo de los hilos</h4>
    ${lineas}
    <div class="lt-eje"><span>0 ms</span><span>${ms(fin)}</span></div>
    <p class="lt-leyenda">
      <span class="muestra sc"></span> en la sección crítica (revisa → actualiza)
      <span class="muestra espera"></span> esperando el mutex
    </p>

    <h4>Ejecución de los hilos</h4>
    <div class="tabla-desplazable">
      <table class="tabla eventos">
        <thead><tr>
          <th title="Orden en que cada hilo entró a la sección crítica">#</th>
          <th>Hilo</th>
          <th>Operación solicitada</th>
          <th>Estado antes</th>
          <th>Resultado</th>
          <th>Estado después</th>
        </tr></thead>
        <tbody>${filas}</tbody>
      </table>
    </div>

    <h4>Estado final del recurso compartido</h4>
    <div class="transicion">
      <div><span class="tenue pequeno">Inicial</span>${htmlEstado(r.tipo, r.estado_inicial)}</div>
      <span class="flecha" aria-hidden="true">→</span>
      <div><span class="tenue pequeno">Final</span>${htmlEstado(r.tipo, r.estado_final, r.estado_inicial)}</div>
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
  cargarEnReproductor(datos.resultados[0]);
  seccionResultado.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function comparar() {
  const datos = await pedirSimulacion(Object.keys(TITULOS), botonComparar, "Comparando…");
  if (!datos) return;
  detener();
  seccionResultado.hidden = true;
  seccionComparacion.hidden = false;
  seccionComparacion.innerHTML = htmlComparacion(datos);
  seccionComparacion.querySelectorAll("[data-ver]").forEach((boton) => {
    boton.addEventListener("click", () => {
      const r = datos.resultados.find((x) => x.clave === boton.dataset.ver);
      const [tipo, mutex] = r.clave.split("_");
      formulario.querySelector(`input[name="tipo"][value="${tipo}"]`).checked = true;
      formulario.querySelector(`input[name="mutex"][value="${mutex}"]`).checked = true;
      cargarEnReproductor(r);
      seccionResultado.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
  seccionComparacion.scrollIntoView({ behavior: "smooth", block: "start" });
}

function htmlComparacion(datos) {
  const porClave = Object.fromEntries(datos.resultados.map((r) => [r.clave, r]));
  const cfg = datos.configuracion;

  const celda = (clave) => {
    const r = porClave[clave];
    const est = r.estadistica;
    const bien = est.inconsistentes === 0;
    return `<div class="celda ${bien ? "ok" : "mal"}">
      <span class="celda-icono" aria-hidden="true">${bien ? "✅" : "⚠️"}</span>
      <strong>${bien ? "Funciona bien" : "Falla"}</strong>
      <span class="pequeno">Salió mal ${est.inconsistentes} de ${est.repeticiones} veces</span>
      <span class="pequeno tenue">Personas con impresora: ${r.obtenidos} (lo correcto es ${r.esperado})</span>
      <button type="button" class="boton-secundario" data-ver="${clave}">Ver paso a paso</button>
    </div>`;
  };

  const sinFalla = porClave.basico_sin.estadistica.inconsistentes + porClave.complejo_sin.estadistica.inconsistentes;
  const conFalla = porClave.basico_mutex.estadistica.inconsistentes + porClave.complejo_mutex.estadistica.inconsistentes;
  let conclusion = "Compara las columnas: el candado es lo que marca la diferencia.";
  if (sinFalla > 0 && conFalla === 0) {
    conclusion = "Sin candado el programa falla, sin importar cómo guarde la información. " +
      "Con candado funciona siempre: el mutex evita la condición de carrera.";
  } else if (sinFalla === 0) {
    conclusion = "Con esta configuración no apareció el error. Prueba subir el tiempo entre revisar y actualizar " +
      "en Opciones avanzadas (por ejemplo, 10 ms).";
  }

  return `
    <p class="sobretitulo">Comparación</p>
    <h2>Las 4 combinaciones</h2>
    <p class="tenue pequeno">${cfg.usuarios} personas · ${cfg.impresoras_libres} impresora(s) libre(s) ·
      cada combinación se repitió ${cfg.repeticiones} veces</p>
    <div class="matriz">
      <div></div>
      <div class="matriz-cabecera">🔓 Sin candado</div>
      <div class="matriz-cabecera">🔒 Con candado</div>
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
