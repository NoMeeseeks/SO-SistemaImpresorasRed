// Paso 4 · Imprimir el pliego. Coreografía corta (silencio → captura → imposición
// → print) sobre una "mesa de montaje" que ES el documento impreso: se construye
// con las mismas funciones de app.js (window.appImpresoras), así que lo que se ve
// ensamblarse es lo que sale del PDF. Si el módulo no carga, app.js imprime la
// página con las reglas mínimas de @media print.

const api = window.appImpresoras;
const html = document.documentElement;
const reducida = matchMedia("(prefers-reduced-motion: reduce)");

const GLIFOS = {
  "🔒": "candado", "🔓": "candado-abierto", "🔔": "campana", "⚠️": "aviso", "⚠": "aviso", "✅": "ok", "✓": "ok", "✗": "mal",
  "🖨️": "prensa", "🖨": "prensa", "🧍": "fila", "🔁": "reintento", "👀": "ojo", "🙋": "carro", "↩️": "devolver", "↩": "devolver",
  "😞": "salida", "⏳": "espera", "💡": "idea", "🔢": "contador", "📋": "lista", "👤": "carro",
};
const EMOJIS = new RegExp(Object.keys(GLIFOS).sort((a, b) => b.length - a.length).map((e) => e.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g");

// Los emojis de la pantalla se sustituyen por glifos de trazo en el pliego.
function glifos(htmlTexto) {
  return htmlTexto.replace(EMOJIS, (e) => `<svg class="glifo" aria-hidden="true"><use href="#g-${GLIFOS[e]}"/></svg>`);
}

const estado = { dialogo: null, animaciones: [], ensamblando: false, sincrono: false, focoPrevio: null, listo: false, sesion: 0, enCurso: false, camaraVolada: false, saltado: false };

if (api) {
  document.addEventListener("app:imprimir", (ev) => {
    if (!ev.detail || !ev.detail.r) return;        // sin simulación: que app.js imprima la página
    ev.preventDefault();
    iniciar(ev.detail);
  });

  // Ctrl/Cmd+P sin pasar por el botón: el documento se construye en seco con la
  // última captura disponible y declara honestamente en qué paso va.
  window.addEventListener("beforeprint", () => {
    if (estado.dialogo && !estado.dialogo.hidden) return;
    const detalle = api.estadoReproductor();
    if (!detalle.r) return;
    const escena = window.escena3d;
    let capturas = escena && escena.ultimaCaptura ? escena.ultimaCaptura : [];
    if (!capturas.length && escena) { try { capturas = escena.capturarSincrono(); capturas.paso = detalle.i; } catch (_) { capturas = []; } }
    construir(Object.assign({}, detalle, { capturas, datosComparacion: api.datosComparacion() }));
    estado.sincrono = true;
    estado.dialogo.hidden = false;
    estado.dialogo.classList.remove("ensamblando");
    html.classList.add("pliego-activo");
  });
  window.addEventListener("afterprint", () => {
    if (estado.sincrono) { estado.sincrono = false; cerrar({ sinFoco: true }); }
  });

  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape") return;
    const abierto = estado.dialogo && !estado.dialogo.hidden;
    if (estado.enCurso && !abierto) { ev.preventDefault(); abortar(); return; }   // aún en el silencio o la captura
    if (!abierto) return;
    ev.preventDefault();
    if (estado.ensamblando) saltar(); else cerrar();
  });
}

async function iniciar(detalle) {
  if (estado.enCurso) return;                               // un doble clic no ensambla dos pliegos
  estado.enCurso = true;
  const sesion = ++estado.sesion;                           // cerrar() invalida la sesión: nada después imprime
  const vigente = () => sesion === estado.sesion;
  estado.focoPrevio = document.activeElement;
  html.classList.add("imprimiendo");                        // silencio: los controles se apartan
  try {
    await esperar(reducida.matches ? 120 : 300);
    if (!vigente()) return;
    let capturas = [];
    const escena = window.escena3d;
    if (escena) {
      try {
        estado.camaraVolada = true;
        await escena.volarA("mesa");
        if (!vigente()) return;
        capturas = await escena.capturar();
      } catch (_) { capturas = []; }
    }
    if (!vigente()) return;
    construir(Object.assign({}, detalle, { capturas }));
    abrir();
    await coreografia();
    if (!vigente() || estado.dialogo.hidden) return;
    estado.listo = true;
    fijarEstado(`Pliego listo · ${estado.dialogo.querySelectorAll(".hoja").length} secciones`);
    const boton = estado.dialogo.querySelector('[data-pliego="imprimir"]');
    boton.focus();
    window.print();
  } finally {
    estado.enCurso = false;
  }
}

function esperar(ms) { return new Promise((res) => setTimeout(res, ms)); }

// Cancela un Paso 4 que todavía no mostró el diálogo: nada se construye ni se imprime.
function abortar() {
  estado.sesion++;
  html.classList.remove("imprimiendo");
  if (window.escena3d && estado.camaraVolada) { window.escena3d.liberarCamara(); estado.camaraVolada = false; }
  if (estado.focoPrevio && estado.focoPrevio.isConnected) estado.focoPrevio.focus({ preventScroll: true });
  estado.focoPrevio = null;
}

function fijarEstado(texto) { estado.dialogo.querySelector(".pliego-estado").textContent = texto; }

// ---------------------------------------------------------------- construcción

function construir({ r, cfg, pasos, i, capturas, datosComparacion }) {
  if (!estado.dialogo) {
    estado.dialogo = document.createElement("div");
    estado.dialogo.id = "pliego-impresion";
    estado.dialogo.setAttribute("role", "dialog");
    estado.dialogo.setAttribute("aria-modal", "true");
    estado.dialogo.setAttribute("aria-labelledby", "pliego-titulo");
    estado.dialogo.tabIndex = -1;
    estado.dialogo.hidden = true;
    document.body.append(estado.dialogo);
    estado.dialogo.addEventListener("click", (ev) => {
      const boton = ev.target.closest("[data-pliego]");
      if (!boton) return;
      if (boton.dataset.pliego === "imprimir") { if (estado.ensamblando) saltar(); else window.print(); }   // saltar ya imprime una vez al terminar
      if (boton.dataset.pliego === "volver") cerrar();
      if (boton.dataset.pliego === "saltar") saltar();
    });
  }
  const e = api.escapar;
  const total = pasos.length;
  const esFinal = i === total - 1;
  const capturaHeroe = capturas.find((c) => c.nombre === "mesa") || capturas[0];
  const capturaNave = capturas.find((c) => c.nombre === "nave");
  const pasoCaptura = capturas.paso !== undefined ? capturas.paso : i;
  const ahora = new Date();
  const fecha = ahora.toLocaleDateString("es", { day: "2-digit", month: "short", year: "numeric" }).replace(".", "");
  const hora = ahora.toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });
  const tirada = (window.escena3d && window.escena3d.semilla) || "—";
  const titulo = api.TITULOS[r.clave];
  const participantes = r.personas.filter((p) => !p.previo);
  const previos = r.personas.filter((p) => p.previo);
  const prensas = r.tipo === "complejo" ? Object.keys(r.estado_inicial).length : cfg.impresoras_libres;
  const subtitulo = `${titulo} · ${api.plural(participantes.length, "carro", "carros")}${previos.length ? ` + ${previos.map((p) => p.nombre).join(", ")} (ya imprimía)` : ""} · ${api.plural(prensas, "prensa", "prensas")}`;
  const notaCaptura = !capturas.length ? "Sin captura de la escena" : (pasoCaptura === total - 1 ? "Estado final" : `Captura en el paso ${pasoCaptura + 1} de ${total}`);
  const escenaNota = window.escena3d ? `escena con Three.js r169 ${window.THREE_LOCAL ? "vendorizado" : "cargado desde el CDN"}` : "sin escena 3D";

  const heroe = capturaHeroe
    ? `<figure class="doc-heroe pieza" data-pieza="captura">
        <div class="marcas"><i></i><i></i><i></i><i></i><img src="${capturaHeroe.url}" width="${capturaHeroe.ancho}" height="${capturaHeroe.alto}" alt="${e(capturaHeroe.titulo)}"></div>
        <figcaption>${e(notaCaptura)}: pilas de hojas por impresora en orden de obtención; dos pilas solapadas en la misma fila = dos personas en la misma impresora. El número es el orden de llegada.</figcaption>
      </figure>`
    : `<div class="doc-heroe pieza doc-sin-captura">Sin captura de la escena 3D (WebGL no disponible o escena desactivada). El resumen de abajo recoge el mismo resultado.</div>`;

  const estadoInicial = r.tipo === "basico"
    ? `<code>libres = ${r.estado_inicial}</code>`
    : Object.entries(r.estado_inicial).map(([imp, u]) => `<code>${e(imp)}: ${u ? e(u) : "libre"}</code>`).join(" · ");
  const fichas = `
    <div class="doc-fichas">
      <div class="doc-ficha pieza"><h2><span class="n">1</span> Recurso</h2>
        <p><strong>${r.tipo === "basico" ? "Un contador" : "Una lista con nombres"}</strong></p>
        <p class="tec">${r.tipo === "basico" ? "tipo básico · int" : "tipo complejo · dict"}</p>
        <p>${estadoInicial}</p></div>
      <div class="doc-ficha pieza"><h2><span class="n">2</span> Candado</h2>
        <p><strong>${r.mutex ? "Con candado y fila" : "Sin candado"}</strong></p>
        <p class="tec">${r.mutex ? "mutex + threading.Condition · fila FIFO por turnos" : "sin sincronización · espera activa"}</p>
        <p>${r.mutex ? "Uno a la vez en la sección crítica; quien no encuentra impresora espera su turno." : `Quien no encuentra impresora vuelve a preguntar cada ${cfg.reintento_ms} ms.`}</p></div>
      <div class="doc-ficha pieza"><h2><span class="n">3</span> Personas</h2>
        <p><strong>${api.plural(cfg.usuarios, "persona", "personas")}${previos.length ? " + Pedro" : ""} · ${api.plural(cfg.impresoras_libres, "impresora libre", "impresoras libres")}</strong></p>
        <p class="tec">pausa ${cfg.pausa_ms} ms · página ${cfg.tiempo_pagina_ms} ms · llegadas ${cfg.llegada_ms} ms · reintento ${cfg.reintento_ms} ms</p>
        <p>${api.plural(cfg.repeticiones, "repetición", "repeticiones")}; se muestra la ${r.repeticion_mostrada || 1}.</p></div>
    </div>`;

  const veredicto = esFinal
    ? `<section class="pieza" data-pieza="veredicto">${glifos(api.htmlVeredicto(r, cfg, { sinAcciones: true }))}</section>`
    : `<section class="pieza doc-sin-captura" data-pieza="veredicto">La reproducción va por el paso ${i + 1} de ${total}; el veredicto completo aparece al llegar al final. Aun así, el resultado de la simulación es: <strong>${e(api.tituloVeredicto(r).replace(/^[^\wÁÉÍÓÚáéíóúñ¿]+/, ""))}</strong>.</section>`;

  const leyenda = `
    <footer class="doc-leyenda">
      <span><svg class="glifo"><use href="#g-carro"/></svg> carro = persona (hilo)</span>
      <span><svg class="glifo"><use href="#g-prensa"/></svg> prensa = impresora</span>
      <span><svg class="glifo"><use href="#g-contador"/></svg> pupitre = información compartida</span>
      <span><svg class="glifo"><use href="#g-barrera"/></svg> barrera y baliza = candado</span>
      <span><svg class="glifo"><use href="#g-carril"/></svg> carril numerado = fila de turnos</span>
      <span><svg class="glifo"><use href="#g-mesa"/></svg> mesa de luz = veredicto</span>
      ${r.tipo === "basico" ? '<span class="convencion">Convención del contador: con un <code>int</code> el programa no sabe qué impresora usa cada quien; la escena asigna la primera libre solo para dibujar.</span>' : ""}
    </footer>`;

  const pagina1 = `
    <section class="hoja hoja-1">
      <header class="doc-linea"><span>${e(fecha)} · ${e(hora)}</span><span>${e(titulo)}</span><span>Tirada n.º ${e(tirada)}</span></header>
      <h1 id="pliego-titulo" class="doc-titulo">Orden de trabajo</h1>
      <p class="doc-subtitulo">${e(subtitulo)}</p>
      <p class="doc-veredicto-titulo ${r.correcto ? "ok" : "mal"}">${glifos(e(api.tituloVeredicto(r)))}</p>
      ${heroe}
      ${fichas}
      <div class="doc-tira pieza" data-pieza="tira">${svgTira(r)}</div>
      ${veredicto}
      ${leyenda}
    </section>`;

  const narracion = pasos.slice(0, i + 1).map((p) => `
    <li>
      <span class="t">${!Number.isFinite(p.t) ? "fin" : (p.t < 0 ? "inicio" : api.ms(p.t))}</span>
      <span>${p.e ? `<span class="chip-hilo ${api.claseColor(p.e.hilo)}">${e(p.e.hilo)}</span>` : ""}${glifos(e(p.texto))}${p.alerta ? `<div class="alerta">${glifos(e(p.alerta))}</div>` : ""}</span>
    </li>`).join("");
  const pagina2 = `
    <section class="hoja hoja-2">
      <h2 class="doc-h2">Qué pasó, paso a paso${i < total - 1 ? ` (hasta el paso ${i + 1} de ${total})` : ""}</h2>
      <ol class="doc-narracion">${narracion}</ol>
      <h2 class="doc-h2">Línea de tiempo de los hilos</h2>
      <div class="doc-tiempo">${svgLineaDeTiempo(r)}</div>
      <p class="doc-leyenda-tiempo"><span><i style="background:#1a1c1e"></i>sección crítica (revisa → actualiza)</span><span><i style="background:rgba(26,28,30,.35)"></i>imprimiendo</span><span><i style="background:repeating-linear-gradient(135deg,#585d63 0 2px,transparent 2px 5px);border:.5pt dashed #585d63"></i>esperando (fila, candado o preguntando)</span></p>
      ${capturaNave ? `<figure class="doc-captura-2"><img src="${capturaNave.url}" width="${capturaNave.ancho}" height="${capturaNave.alto}" alt="${e(capturaNave.titulo)}"><figcaption>${e(capturaNave.titulo)} (${e(notaCaptura.toLowerCase())}).</figcaption></figure>` : ""}
    </section>`;

  const matriz = datosComparacion ? svgMatriz(datosComparacion) : "";
  const configuracion = Object.assign({}, cfg);
  const pagina3 = `
    <section class="hoja hoja-3">
      <h2 class="doc-h2">Detalle técnico de los hilos (c–h)</h2>
      ${glifos(api.htmlDetalleTecnico(r))}
      ${matriz}
      <h3 class="doc-h3">Configuración (reproducible)</h3>
      <pre class="doc-json">${e(JSON.stringify(configuracion, null, 1).replace(/\n\s*/g, " "))}</pre>
      <p class="doc-colofon">Hecho en Python: <code>threading.Thread</code>, <code>threading.Lock</code> + <code>threading.Condition</code> y fila FIFO por turnos (un semáforo con turnos); interfaz con Flask; ${e(escenaNota)}. Tirada n.º ${e(tirada)} · ${e(notaCaptura.toLowerCase())} · ${e(fecha)} ${e(hora)}.</p>
    </section>`;

  const pie = `Orden de trabajo · ${titulo} · tirada ${tirada}`;
  estado.dialogo.innerHTML = `
    <div class="pliego-controles">
      <p class="pliego-estado" aria-live="polite">Ensamblando el pliego…</p>
      <ol class="etapas" aria-label="Etapas que recoge el pliego">
        <li class="hecha">Recurso</li><li class="hecha">Candado</li><li class="hecha">Personas</li>
        <li class="${i > 0 ? "hecha" : ""}">Reproducción</li><li class="${esFinal ? "hecha" : ""}">Veredicto</li><li class="pliego">Pliego</li>
      </ol>
      <div class="pliego-botones">
        <button type="button" class="boton-secundario" data-pliego="saltar">Saltar</button>
        <button type="button" class="boton-principal" data-pliego="imprimir">Imprimir ahora</button>
        <button type="button" class="boton-secundario" data-pliego="volver">Volver al taller</button>
      </div>
    </div>
    <article class="documento">${pagina1}${pagina2}${pagina3}</article>`;
  estado.dialogo.querySelectorAll(".hoja").forEach((h, k, todas) => { h.dataset.pie = `${pie} · sección ${k + 1} de ${todas.length}`; });
  // Los detalles plegados de la página se abren dentro del documento.
  estado.dialogo.querySelectorAll("details").forEach((d) => { d.open = true; });
}

// Tira de tiempos de los hilos (misma regla de ms que la mesa de luz): un SVG por persona.
function svgTira(r) {
  const tMax = Math.max(1, ...r.eventos.map((ev) => ev.t_fin));
  const personas = r.personas.slice().sort((a, b) => api.numeroHilo(a.hilo) - api.numeroHilo(b.hilo));
  const filaAlto = personas.length > 8 ? 8 : 12;
  const W = 700, izq = 110, der = 10, H = personas.length * filaAlto + 22;
  const x = (t) => izq + (t / tMax) * (W - izq - der);
  const colores = getComputedStyle(document.documentElement);
  const tinta = (hilo) => colores.getPropertyValue("--" + api.claseColor(hilo).replace("hilo-", "")).trim() || "#1a1c1e";
  let s = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Intervalos de impresión de cada persona">`;
  personas.forEach((p, k) => {
    const y = k * filaAlto + 4;
    s += `<text x="${izq - 8}" y="${y + 10}" text-anchor="end" font-family="ui-monospace, Menlo, monospace" font-size="8.5" fill="#1a1c1e">${api.escapar(p.hilo)} · ${api.escapar(p.nombre)}</text>`;
    s += `<rect x="${izq}" y="${y}" width="${W - izq - der}" height="${filaAlto - 3}" fill="#f1f1ed"/>`;
    if (p.t_solicitud !== null && p.t_revisa !== null && p.t_revisa - p.t_solicitud > 0.3) {
      s += `<rect x="${x(p.t_solicitud)}" y="${y + 1}" width="${Math.max(1, x(p.t_revisa) - x(p.t_solicitud))}" height="${filaAlto - 5}" fill="none" stroke="#585d63" stroke-width=".6" stroke-dasharray="2 1.5"/>`;
    }
    if (p.t_obtiene !== null && p.t_fin_impresion !== null) {
      s += `<rect x="${x(p.t_obtiene)}" y="${y}" width="${Math.max(2, x(p.t_fin_impresion) - x(p.t_obtiene))}" height="${filaAlto - 3}" fill="${tinta(p.hilo)}"/>`;
    }
  });
  const ejeY = personas.length * filaAlto + 6;
  s += `<line x1="${izq}" y1="${ejeY}" x2="${W - der}" y2="${ejeY}" stroke="#1a1c1e" stroke-width=".8"/>`;
  const paso = pasoBonito(tMax / 8);
  for (let t = 0; t <= tMax + 1e-6; t += paso) {
    s += `<line x1="${x(t)}" y1="${ejeY}" x2="${x(t)}" y2="${ejeY + 4}" stroke="#1a1c1e" stroke-width=".8"/>`;
    s += `<text x="${x(t)}" y="${ejeY + 13}" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="7.5" fill="#585d63">${Math.round(t)} ms</text>`;
  }
  return s + "</svg>";
}

function pasoBonito(bruto) {
  const pot = Math.pow(10, Math.floor(Math.log10(Math.max(1e-6, bruto))));
  return [1, 2, 5, 10].map((k) => k * pot).find((k) => k >= bruto) || pot * 10;
}

// Línea de tiempo completa para papel: espera, sección crítica e impresión, en el mismo eje.
function svgLineaDeTiempo(r) {
  const tMax = Math.max(1, ...r.eventos.map((ev) => ev.t_fin)) * 1.04;
  const personas = r.personas.slice().sort((a, b) => api.numeroHilo(a.hilo) - api.numeroHilo(b.hilo));
  const W = 700, izq = 110, der = 10, filaAlto = 16, H = personas.length * filaAlto + 26;
  const x = (t) => izq + (t / tMax) * (W - izq - der);
  const colores = getComputedStyle(document.documentElement);
  const tinta = (hilo) => colores.getPropertyValue("--" + api.claseColor(hilo).replace("hilo-", "")).trim() || "#1a1c1e";
  let s = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Línea de tiempo de los hilos">
    <defs><pattern id="doc-rayas" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.5" height="4" fill="#585d63" fill-opacity=".6"/></pattern></defs>`;
  personas.forEach((p, k) => {
    const y = k * filaAlto + 4;
    const propios = r.eventos.filter((ev) => ev.usuario === p.nombre);
    s += `<text x="${izq - 8}" y="${y + 11}" text-anchor="end" font-family="ui-monospace, Menlo, monospace" font-size="8.5" fill="#1a1c1e">${api.escapar(p.hilo)} · ${api.escapar(p.nombre)}</text>`;
    s += `<rect x="${izq}" y="${y}" width="${W - izq - der}" height="${filaAlto - 3}" fill="#f1f1ed"/>`;
    if (p.t_solicitud !== null) {
      const hasta = p.t_revisa !== null ? p.t_revisa : (propios.length ? Math.max(...propios.map((ev) => ev.t_fin)) : tMax);
      if (hasta - p.t_solicitud > 0.3) s += `<rect x="${x(p.t_solicitud)}" y="${y + 1}" width="${x(hasta) - x(p.t_solicitud)}" height="${filaAlto - 5}" fill="url(#doc-rayas)" stroke="#585d63" stroke-width=".5" stroke-dasharray="2 1.5"/>`;
    }
    const impresion = propios.find((ev) => ev.operacion === "imprimir");
    const devolucion = propios.find((ev) => ev.operacion === "liberar");
    if (r.mutex && impresion && devolucion && devolucion.t_inicio - impresion.t_fin > 0.3) {
      s += `<rect x="${x(impresion.t_fin)}" y="${y + 1}" width="${x(devolucion.t_inicio) - x(impresion.t_fin)}" height="${filaAlto - 5}" fill="url(#doc-rayas)" stroke="#585d63" stroke-width=".5" stroke-dasharray="2 1.5"/>`;
    }
    for (const ev of propios) {
      if (ev.operacion === "imprimir") s += `<rect x="${x(ev.t_inicio)}" y="${y + 2}" width="${Math.max(1, x(ev.t_fin) - x(ev.t_inicio))}" height="${filaAlto - 7}" fill="${tinta(p.hilo)}" fill-opacity=".35"/>`;
    }
    for (const ev of propios) {
      if (ev.operacion === "asignar" || ev.operacion === "liberar") s += `<rect x="${x(ev.t_inicio)}" y="${y}" width="${Math.max(2, x(ev.t_fin) - x(ev.t_inicio))}" height="${filaAlto - 3}" fill="${tinta(p.hilo)}"/>`;
    }
  });
  const ejeY = personas.length * filaAlto + 6;
  s += `<line x1="${izq}" y1="${ejeY}" x2="${W - der}" y2="${ejeY}" stroke="#1a1c1e" stroke-width=".8"/>`;
  const paso = pasoBonito(tMax / 8);
  for (let t = 0; t <= tMax + 1e-6; t += paso) {
    s += `<line x1="${x(t)}" y1="${ejeY}" x2="${x(t)}" y2="${ejeY + 4}" stroke="#1a1c1e" stroke-width=".8"/>`;
    s += `<text x="${x(t)}" y="${ejeY + 13}" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="7.5" fill="#585d63">${Math.round(t)} ms</text>`;
  }
  return s + "</svg>";
}

function svgMatriz(datos) {
  const porClave = Object.fromEntries(datos.resultados.map((r) => [r.clave, r]));
  const celda = (clave) => {
    const est = porClave[clave].estadistica;
    const bien = est.inconsistentes === 0;
    return `<td class="${bien ? "ok" : "mal"}">${bien ? "Funciona bien" : "Falla"}<br><span style="font-weight:400;color:#585d63">salió mal ${est.inconsistentes} de ${est.repeticiones}</span></td>`;
  };
  return `<h3 class="doc-h3">Las 4 combinaciones (${api.plural(datos.configuracion.usuarios, "persona", "personas")} · ${api.plural(datos.configuracion.impresoras_libres, "impresora libre", "impresoras libres")} · ${api.plural(datos.configuracion.repeticiones, "repetición", "repeticiones")})</h3>
    <table class="doc-matriz"><thead><tr><th></th><th>Sin candado</th><th>Con candado y fila</th></tr></thead>
    <tbody><tr><th>Contador</th>${celda("basico_sin")}${celda("basico_mutex")}</tr><tr><th>Lista con nombres</th>${celda("complejo_sin")}${celda("complejo_mutex")}</tr></tbody></table>`;
}

// ---------------------------------------------------------------- diálogo y coreografía

function abrir() {
  const d = estado.dialogo;
  d.classList.add("ensamblando");
  d.hidden = false;
  html.classList.add("pliego-activo");
  d.scrollTop = 0;
  document.querySelectorAll("body > :not(#pliego-impresion):not(.sprite)").forEach((el) => { el.inert = true; });
  d.focus({ preventScroll: true });
}

function cerrar(opciones) {
  const d = estado.dialogo;
  if (!d) return;
  estado.sesion++;                                          // cualquier iniciar() en vuelo se detiene
  saltar();
  d.hidden = true;
  d.classList.remove("ensamblando");
  html.classList.remove("pliego-activo");
  document.querySelectorAll("[inert]").forEach((el) => { el.inert = false; });
  html.classList.remove("imprimiendo");
  if (window.escena3d && estado.camaraVolada) { window.escena3d.liberarCamara(); estado.camaraVolada = false; }
  estado.listo = false;
  if (!(opciones && opciones.sinFoco)) {
    const foco = estado.focoPrevio && estado.focoPrevio.isConnected ? estado.focoPrevio : document.querySelector("[data-imprimir]");
    if (foco) foco.focus({ preventScroll: true });
  }
  estado.focoPrevio = null;
}

function saltar() {
  estado.saltado = true;
  for (const a of estado.animaciones) { try { a.finish(); } catch (_) { /* ya terminó */ } }
  estado.animaciones = [];
  estado.ensamblando = false;
  if (estado.dialogo) terminarEnSeco(estado.dialogo);
}

// Deja todas las piezas en su estado final sin animación.
function terminarEnSeco(d) {
  d.querySelectorAll(".hoja-1, .pieza, .marcas i").forEach((p) => { p.style.opacity = "1"; p.style.transform = "none"; p.style.clipPath = "none"; });
  d.classList.remove("ensamblando");
}

function animar(el, cuadros, opciones) {
  const a = el.animate(cuadros, Object.assign({ fill: "both" }, opciones));
  estado.animaciones.push(a);
  return a.finished.catch(() => {});
}

async function coreografia() {
  const d = estado.dialogo;
  estado.ensamblando = true;
  estado.saltado = false;
  const suave = reducida.matches;
  const salida = "cubic-bezier(.16, 1, .3, 1)";
  const hoja = d.querySelector(".hoja-1");
  fijarEstado("Mesa de montaje");
  // La hoja se posa sobre el hormigón.
  await animar(hoja, suave ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: "translateY(24px)" }, { opacity: 1, transform: "none" }], { duration: suave ? 160 : 320, easing: salida });
  if (estado.saltado) return;                                  // Esc o "Saltar": todo queda en seco
  // Marcas de corte, escalonadas.
  const marcas = [...d.querySelectorAll(".marcas i")];
  marcas.forEach((m, k) => animar(m, [{ opacity: 0, transform: "scale(.6)" }, { opacity: 1, transform: "none" }], { duration: suave ? 120 : 180, delay: suave ? 0 : k * 60, easing: salida }));
  // La captura se revela de arriba abajo, como una hoja saliendo de la bandeja.
  fijarEstado("Captura de la mesa de luz");
  const captura = d.querySelector('[data-pieza="captura"]');
  if (captura) {
    await animar(captura, suave ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1, clipPath: "inset(0 0 100% 0)" }, { opacity: 1, clipPath: "inset(0 0 0 0)" }], { duration: suave ? 200 : 420, easing: salida });
    if (estado.saltado) return;
  }
  // Imposición: las piezas se posan en su casilla y "sellan".
  fijarEstado("Imposición de las etapas");
  const piezas = [...d.querySelectorAll(".hoja-1 .pieza")].filter((p) => p !== captura);
  const promesas = piezas.map((p, k) => animar(p,
    suave ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: "translateY(18px)" }, { opacity: .85, transform: "none", offset: .7 }, { opacity: 1, transform: "none" }],
    { duration: suave ? 160 : 340, delay: suave ? 0 : k * 140, easing: salida }));
  await Promise.all(promesas);
  if (estado.saltado) return;
  d.classList.remove("ensamblando");
  estado.ensamblando = false;
}
