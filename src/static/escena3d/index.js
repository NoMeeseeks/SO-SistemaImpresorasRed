// Escena 3D del taller de prensas. Módulo aditivo: escucha los CustomEvent que
// emite app.js (la única fuente de verdad) y dibuja exactamente el mismo estado
// que las tarjetas y la narración. Si no puede arrancar (sin WebGL, ?3d=0), la
// página se comporta como siempre.

import * as THREE from "three";
import { leerTema } from "./tema.js";
import { semillaSesion, crearAzar } from "./ruido.js";
import { Mundo } from "./mundo.js";
import { distribuir, camaraCapitulo, camaraCaptura, fovPara } from "./disposicion.js";
import { prepararContexto, calcularPose, poseConfiguracion } from "./pose.js";
import { Actor, CURVAS, duracionTransicion } from "./animacion.js";
import { capturar, decodificar } from "./captura.js";

const params = new URLSearchParams(location.search);
const html = document.documentElement;

function hayWebGL() {
  try {
    const cv = document.createElement("canvas");
    return Boolean(cv.getContext("webgl2"));     // Three r163+ exige WebGL 2
  } catch (_) { return false; }
}

function arrancar() {
  if (params.get("3d") === "0") return;                    // salida de emergencia: la página de siempre
  const anclaje = document.getElementById("escena3d-anclaje");
  if (!anclaje || !hayWebGL()) return;

  const api = window.appImpresoras;
  const tema = leerTema();
  const semilla = semillaSesion();
  const azar = crearAzar(semilla);
  const reducida = matchMedia("(prefers-reduced-motion: reduce)");
  const estrecho = matchMedia("(max-width: 900px)");

  // ---------- DOM: contenedor viajero, etiquetas, tira de control, aviso
  const cont = document.createElement("div");
  cont.id = "escena3d";
  cont.setAttribute("aria-hidden", "true");
  const canvas = document.createElement("canvas");
  const etiquetas = document.createElement("div"); etiquetas.className = "escena-etiquetas";
  const aviso = document.createElement("div"); aviso.className = "escena-aviso";
  const tira = document.createElement("div"); tira.className = "tira"; tira.hidden = true;
  tira.innerHTML = '<div class="tira-pista"></div><span class="tira-lector">t = 0.0 ms</span>';
  cont.append(canvas, etiquetas, aviso, tira);
  let hud = null;
  if (params.get("depurar") === "1") { hud = document.createElement("div"); hud.className = "escena-hud"; cont.append(hud); }

  // ---------- renderizador y cámara (si el contexto falla, la página queda intacta)
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: false });
    renderer.info.autoReset = false;
  } catch (error) {
    console.warn("Escena 3D desactivada:", error && error.message);
    return;
  }
  anclaje.append(cont);
  html.classList.add("con-escena");
  canvas.addEventListener("webglcontextlost", (ev) => { ev.preventDefault(); aviso.textContent = "Se perdió el contexto gráfico; la página sigue funcionando sin la escena."; });
  canvas.addEventListener("webglcontextrestored", () => { aviso.textContent = ""; solicitar(); });
  renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;     // los hex del CSS y del WebGL coinciden
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const camara = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  const mundo = new Mundo({ tema, azar });

  const estado = {
    modo: "configurando",          // configurando | cargando | reproduciendo | final | comparando
    cfg: null, ctx: null, pose: null, ultimoI: null,
    capituloScroll: "pupitre", capituloForzado: null, capitulo: null,
    hover: null, nivelDegradacion: 0, ultimaCaptura: null, enHueco: false, dispuestoPara: null,
  };
  const rig = new Actor({ pos: [3.4, 2.3, 4.9], mira: [0.8, 0.8, 0.7] });
  const parallax = { x: 0, y: 0, tx: 0, ty: 0 };

  // ---------- bucle de render bajo demanda
  let pedido = 0, ultimo = performance.now(), tiempos = [], fpsCuenta = 0, fpsDesde = performance.now();
  function solicitar() { if (!pedido && !document.hidden) pedido = requestAnimationFrame(cuadro); }
  function cuadro(ahora) {
    pedido = 0;
    const dt = Math.min(0.1, (ahora - ultimo) / 1000);
    ultimo = ahora;
    let vivo = mundo.tick(ahora, dt);
    if (rig.avanzar(ahora)) vivo = true;
    // Parallax críticamente amortiguado hacia el puntero (se apaga con movimiento reducido).
    const k = 1 - Math.exp(-dt / 0.14);
    parallax.x += (parallax.tx - parallax.x) * k;
    parallax.y += (parallax.ty - parallax.y) * k;
    if (Math.abs(parallax.tx - parallax.x) > 0.002 || Math.abs(parallax.ty - parallax.y) > 0.002) vivo = true;
    colocarCamara();
    renderer.info.reset();                       // el HUD cuenta también el pase de sombras
    const t0 = performance.now();
    renderer.render(mundo.escena, camara);
    actualizarEtiquetas();
    medir((performance.now() - t0) / 1000, vivo);   // coste real del cuadro, no el refresco del monitor
    if (vivo) solicitar();
  }

  const _v = new THREE.Vector3(), _der = new THREE.Vector3(), _mira = new THREE.Vector3(), ARRIBA = new THREE.Vector3(0, 1, 0);
  function colocarCamara() {
    const v = rig.valor;
    _mira.set(v.mira[0], v.mira[1], v.mira[2]);
    _v.set(v.pos[0], v.pos[1], v.pos[2]).sub(_mira);
    if (!reducida.matches) {
      _v.applyAxisAngle(ARRIBA, parallax.x * 2.5 * Math.PI / 180);
      _der.crossVectors(ARRIBA, _v).normalize();
      _v.applyAxisAngle(_der, parallax.y * 1.5 * Math.PI / 180);
    }
    camara.position.copy(_v.add(_mira));
    camara.lookAt(_mira);
  }

  // Degradación medida: coste medio de render > 24 ms sostenido → sin sombras → menos píxeles.
  // Nunca se oculta nada que signifique algo (rayado del choque, prensa fantasma).
  function medir(dt, animando) {
    if (hud) {
      fpsCuenta++;
      if (performance.now() - fpsDesde > 500) {
        const info = renderer.info.render;
        hud.textContent = `${Math.round(fpsCuenta / ((performance.now() - fpsDesde) / 1000))} fps · ${info.calls} llamadas · ${info.triangles} tri · tirada ${semilla}`;
        fpsCuenta = 0; fpsDesde = performance.now();
      }
    }
    if (!animando) { tiempos = []; return; }
    tiempos.push(dt);
    if (tiempos.length > 90) tiempos.shift();
    const suma = tiempos.reduce((a, b) => a + b, 0);
    if (tiempos.length >= 60 && suma / tiempos.length > 0.024 && estado.nivelDegradacion < 2) {
      estado.nivelDegradacion++;
      mundo.degradar(estado.nivelDegradacion);
      renderer.setPixelRatio(estado.nivelDegradacion === 1 ? 1 : 0.8);
      tiempos = [];
    }
  }

  // ---------- tamaño
  function redimensionar() {
    const w = cont.clientWidth, h = cont.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camara.aspect = w / h;
    camara.fov = fovPara(camara.aspect);
    camara.updateProjectionMatrix();
    solicitar();
  }
  new ResizeObserver(redimensionar).observe(cont);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) solicitar(); });

  // ---------- capítulos de cámara por scroll (nunca secuestra el scroll ni el tiempo)
  const visibles = new Map();
  const observador = new IntersectionObserver((entradas) => {
    for (const e of entradas) { if (e.isIntersecting) visibles.set(e.target, e.intersectionRatio); else visibles.delete(e.target); }
    let mejor = null, ratio = -1;
    for (const [el, r] of visibles) {
      // Un bloque pequeño totalmente visible (Paso 4) gana a un bloque grande a medias (#resultado).
      const peso = r + (el.classList.contains("paso-cuatro") ? 0.35 : 0);
      if (peso > ratio) { ratio = peso; mejor = el; }
    }
    if (mejor) { estado.capituloScroll = mejor.dataset.capitulo; encuadrar(); }
  }, { threshold: [0, 0.15, 0.3, 0.5, 0.75, 1] });
  function observarCapitulos() {
    observador.disconnect(); visibles.clear();
    document.querySelectorAll("[data-capitulo]").forEach((el) => observador.observe(el));
  }
  observarCapitulos();

  function capituloActual() {
    if (estado.capituloForzado) return estado.capituloForzado;
    const s = estado.capituloScroll;
    if (estado.modo === "cargando") return "cargando";
    if (estado.pose && estado.pose.esFinal && (s === "nave" || s === "mesa")) return "mesa";
    return s;
  }

  function encuadrar(dur) {
    const cap = capituloActual();
    if (cap === estado.capitulo && dur === undefined) return;
    estado.capitulo = cap;
    const d = mundo.d || distribuir(2, 1, false);
    const vista = camaraCapitulo(cap, d);
    rig.ir({ pos: vista.pos, mira: vista.mira }, dur !== undefined ? dur : (reducida.matches ? 220 : 650), CURVAS.vaiven, performance.now());
    solicitar();
  }

  // ---------- etiquetas DOM proyectadas
  const pool = new Map();
  const _proj = new THREE.Vector3();
  function actualizarEtiquetas() {
    const items = [];
    const pose = estado.pose;
    const ancl = mundo.anclas;
    const w = cont.clientWidth, h = cont.clientHeight;
    const todosLosCarros = ancl.carros.length <= 8;
    for (const a of ancl.carros) {
      const c = a.carro;
      const mostrar = todosLosCarros || c.activo || c.enConflicto || (estado.hover && estado.hover.nombre === c.nombre);
      if (!mostrar) continue;
      const resaltada = estado.hover && estado.hover.nombre === c.nombre;
      items.push({
        clave: "c:" + c.nombre, pos: a.pos, clase: (c.enConflicto ? "alerta" : "") + (resaltada ? " resaltada" : ""),
        html: `<span class="tinta" style="background:${c.tinta}"></span>${c.nombre}${c.etiqueta ? `<span class="detalle">${escapar(c.etiqueta)}</span>` : ""}`,
      });
    }
    const impresoras = estado.ctx ? estado.ctx.impresoras : (pose && pose.impresoras) || [];
    const dict = estado.ctx ? estado.ctx.dict : (estado.cfg && estado.cfg.tipo === "complejo");
    if (dict) ancl.prensas.forEach((pos, k) => items.push({ clave: "p:" + k, pos, clase: "maquina" + (pose && pose.prensas[k] && pose.prensas[k].enConflicto ? " alerta" : ""), html: escapar(impresoras[k] || "") }));
    if (pose) {
      for (const e of pose.etiquetas) items.push({ clave: "e:" + e.texto, pos: new THREE.Vector3(e.x, e.y, e.z), clase: e.clase, html: escapar(e.texto) });
      if (pose.fantasma.visible && ancl.fantasma) items.push({ clave: "f", pos: ancl.fantasma, clase: "alerta", html: `El contador cree que hay ${pose.fantasma.cuantas} de más` });
      if (pose.fantasma.deficit && ancl.prensas[0]) items.push({ clave: "fd", pos: ancl.prensas[0].clone().add(new THREE.Vector3(0, 0.3, 0)), clase: "alerta", html: `El contador cree que faltan ${pose.fantasma.deficit}` });
      if (estado.capitulo === "mesa" || estado.capitulo === "banda") {
        for (const p of ancl.pilas) items.push({ clave: "m:" + p.pila.nombre, pos: p.pos, clase: p.pila.banderilla ? "alerta" : "", html: `<strong>${escapar(p.pila.orden)}</strong> ${escapar(p.pila.nombre)}` });
      }
    }
    const vivas = new Set();
    if (estado.capitulo === "mesa") items.sort((a, b) => (b.clave.startsWith("m:") ? 1 : 0) - (a.clave.startsWith("m:") ? 1 : 0));
    for (const it of items.slice(0, 18)) {
      _proj.copy(it.pos).project(camara);
      if (_proj.z > 1) continue;
      const x = (_proj.x * 0.5 + 0.5) * w, y = (-_proj.y * 0.5 + 0.5) * h;
      if (x < -40 || x > w + 40 || y < -20 || y > h - (tira.hidden ? 0 : 64)) continue;
      let el = pool.get(it.clave);
      if (!el) { el = document.createElement("div"); pool.set(it.clave, el); etiquetas.append(el); }
      if (el.dataset.html !== it.html) { el.innerHTML = it.html; el.dataset.html = it.html; }
      el.className = "etiqueta " + (it.clase || "");
      const mitad = el.offsetWidth / 2 + 4;
      const xc = Math.min(Math.max(x, mitad), Math.max(mitad, w - mitad));
      el.style.transform = `translate(${xc.toFixed(1)}px, ${(y - 8).toFixed(1)}px) translate(-50%, -100%)`;
      vivas.add(it.clave);
    }
    for (const [clave, el] of pool) if (!vivas.has(clave)) { el.remove(); pool.delete(clave); }
  }
  function escapar(t) { return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

  // ---------- tira de control (1 ms = una distancia fija)
  function construirTira(ctx) {
    const pista = tira.querySelector(".tira-pista");
    pista.innerHTML = ctx.personas
      .filter((p) => p.t_obtiene !== null && p.t_fin_impresion !== null)
      .map((p) => `<div class="tira-seg" style="left:${(p.t_obtiene / ctx.tMax) * 100}%;width:${((p.t_fin_impresion - p.t_obtiene) / ctx.tMax) * 100}%;background:${ctx.tintas[p.nombre]}" title="${escapar(p.nombre)}"></div>`)
      .join("") + '<div class="tira-cabezal"></div>';
    tira.hidden = false;
  }
  function moverCabezal(tMs, tMax) {
    const cabezal = tira.querySelector(".tira-cabezal");
    if (cabezal) cabezal.style.left = `${(Math.min(tMs, tMax) / tMax) * 100}%`;
    tira.querySelector(".tira-lector").textContent = `t = ${tMs.toFixed(tMs < 10 ? 2 : 1)} ms`;
  }

  // ---------- disposición y poses
  function avisoConvencion(dict) {
    return dict ? "" : "Convención: con un contador el programa no sabe qué impresora usa cada quien; la escena asigna la primera libre solo para dibujar.";
  }
  function claveDisposicion(cfg, ctx) { return [cfg.tipo, cfg.mutex, cfg.usuarios, cfg.impresoras_libres, ctx ? "sim" : "cfg"].join("|"); }
  function disponerPara(cfg, ctx) {
    estado.dispuestoPara = claveDisposicion(cfg, ctx);
    const dict = cfg.tipo === "complejo";
    const impresoras = ctx ? ctx.impresoras : (dict ? ["IMP-1", ...Array.from({ length: cfg.impresoras_libres }, (_, k) => `IMP-${k + 2}`)] : Array.from({ length: cfg.impresoras_libres }, (_, k) => `ranura ${k + 1}`));
    const d = ctx ? ctx.d : distribuir(cfg.usuarios, impresoras.length, cfg.mutex);
    mundo.disponer(d, { mutex: cfg.mutex, nPersonas: cfg.usuarios, impresoras, ctx, dict });
    aviso.textContent = avisoConvencion(dict);
  }

  function aplicarConfiguracion(detalle) {
    const cfg = { tipo: detalle.tipo, mutex: detalle.mutex, usuarios: detalle.usuarios, impresoras_libres: detalle.impresoras_libres };
    estado.cfg = cfg;
    if (estado.modo !== "configurando" && estado.modo !== "comparando") return;   // durante la reproducción manda la bitácora
    if (estado.dispuestoPara !== claveDisposicion(cfg, null)) disponerPara(cfg, null);
    estado.ctx = null;
    estado.pose = poseConfiguracion(cfg, tema, azar);
    tira.hidden = true;
    mundo.aplicar(estado.pose, { dur: reducida.matches ? 200 : 520, resumen: false }, performance.now());
    encuadrar();
    solicitar();
  }

  // ---------- eventos de app.js
  document.addEventListener("escena:configurar", (ev) => aplicarConfiguracion(ev.detail));

  document.addEventListener("escena:cargando", () => {
    volverACasa();
    estado.modo = "cargando";
    mundo.cargando = true;
    aviso.textContent = "Simulando: las prensas calientan…";
    encuadrar();
    solicitar();
  });

  document.addEventListener("escena:error", () => {
    mundo.cargando = false;
    if (estado.ctx && estado.pose) {
      // El reproductor anterior sigue vivo en el DOM: la escena vuelve a seguirlo.
      estado.modo = estado.pose.esFinal ? "final" : "reproduciendo";
      aviso.textContent = avisoConvencion(estado.ctx.dict);
      tira.hidden = false;
      mundo.aplicar(estado.pose, { dur: 200, resumen: true }, performance.now());
      encuadrar();
      solicitar();
      return;
    }
    estado.modo = "configurando";
    aviso.textContent = estado.cfg ? avisoConvencion(estado.cfg.tipo === "complejo") : "";
    if (estado.cfg) aplicarConfiguracion(Object.assign({}, estado.cfg, { origen: "error" }));
    solicitar();
  });

  document.addEventListener("escena:cargar", (ev) => {
    const { r, cfg, pasos } = ev.detail;
    mundo.cargando = false;
    estado.modo = "reproduciendo";
    estado.ultimoI = null;
    estado.ultimaCaptura = null;
    estado.ctx = prepararContexto(r, cfg, pasos, tema, azar);
    estado.cfg = { tipo: r.tipo, mutex: r.mutex, usuarios: cfg.usuarios, impresoras_libres: cfg.impresoras_libres };
    disponerPara(estado.cfg, estado.ctx);
    construirTira(estado.ctx);
    observarCapitulos();
  });

  document.addEventListener("escena:paso", (ev) => {
    const { i, est, duracionPasoMs, reproduciendo, paso } = ev.detail;
    if (!estado.ctx) return;
    const salto = estado.ultimoI !== null && (i < estado.ultimoI || i - estado.ultimoI > 1);
    const manual = !reproduciendo;
    const transicion = duracionTransicion({ duracionPasoMs, reproduciendo, manual, salto, reducida: reducida.matches });
    estado.pose = calcularPose(estado.ctx, i, est, api ? api.textoEstadoPersona : null);
    estado.ultimoI = i;
    estado.modo = paso.tipo === "final" ? "final" : "reproduciendo";
    mundo.aplicar(estado.pose, transicion, performance.now());
    moverCabezal(estado.pose.tMs, estado.ctx.tMax);
    encuadrar();
    solicitar();
    if (paso.tipo === "final") programarCapturaAnticipada();
  });

  document.addEventListener("escena:comparar", () => {
    mundo.cargando = false;
    aviso.textContent = "";
    estado.modo = "comparando";
    if (estado.cfg) aplicarConfiguracion(Object.assign({}, estado.cfg, { origen: "comparar" }));
    observarCapitulos();
    encuadrar();
  });

  // El capítulo técnico suelta el canvas: pasa a una banda sobre la tabla c–h.
  document.addEventListener("escena:tecnico", (ev) => {
    const { abierto, hueco } = ev.detail;
    if (abierto && hueco) {
      if (estrecho.matches) return;           // en estrecho el canvas ya es la banda superior
      hueco.append(cont); estado.enHueco = true;
      html.classList.add("tecnico-abierto");
      estado.capituloForzado = "banda";
    } else {
      volverACasa();
    }
    encuadrar();
    requestAnimationFrame(redimensionar);
  });
  estrecho.addEventListener("change", () => {
    const detalle = document.querySelector("#resultado details.tecnico");
    if (estrecho.matches) volverACasa();
    else if (detalle && detalle.open) document.dispatchEvent(new CustomEvent("escena:tecnico", { detail: { abierto: true, hueco: document.querySelector(".escena3d-hueco") } }));
  });
  function volverACasa() {
    if (!estado.enHueco) return;
    anclaje.append(cont); estado.enHueco = false;
    html.classList.remove("tecnico-abierto");
    if (estado.capituloForzado === "banda") estado.capituloForzado = null;
    requestAnimationFrame(redimensionar);
  }

  // ---------- puntero: parallax y resalte cruzado con las tarjetas
  const raycaster = new THREE.Raycaster();
  const puntero = new THREE.Vector2();
  let hoverPendiente = false;
  cont.addEventListener("pointermove", (ev) => {
    if (ev.pointerType === "touch") return;
    const rect = cont.getBoundingClientRect();
    const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((ev.clientY - rect.top) / rect.height) * 2 - 1;
    puntero.set(nx, -ny);
    if (!reducida.matches) { parallax.tx = nx; parallax.ty = ny; solicitar(); }
    if (!hoverPendiente) { hoverPendiente = true; requestAnimationFrame(resolverHover); }
  });
  cont.addEventListener("pointerleave", () => { parallax.tx = 0; parallax.ty = 0; fijarHover(null); solicitar(); });
  function resolverHover() {
    hoverPendiente = false;
    raycaster.setFromCamera(puntero, camara);
    const toques = raycaster.intersectObjects(mundo.objetosInteractivos(), false);
    let nuevo = null;
    if (toques.length && toques[0].object === mundo.carroCuerpo) {
      const a = mundo.anclas.carros[toques[0].instanceId];
      if (a) nuevo = { nombre: a.nombre };
    }
    fijarHover(nuevo);
  }
  function fijarHover(nuevo) {
    const antes = estado.hover ? estado.hover.nombre : null, despues = nuevo ? nuevo.nombre : null;
    if (antes === despues) return;
    estado.hover = nuevo;
    document.querySelectorAll(".persona.resaltada").forEach((el) => el.classList.remove("resaltada"));
    if (despues) {
      const tarjeta = document.querySelector(`.persona[data-persona="${CSS.escape(despues)}"]`);
      if (tarjeta) tarjeta.classList.add("resaltada");
    }
    cont.style.cursor = despues ? "pointer" : "";
    solicitar();
  }
  // Las tarjetas también resaltan su carro.
  document.addEventListener("mouseover", (ev) => {
    const tarjeta = ev.target.closest && ev.target.closest(".persona[data-persona]");
    if (tarjeta) fijarHover({ nombre: tarjeta.dataset.persona });
  });
  document.addEventListener("mouseout", (ev) => {
    const tarjeta = ev.target.closest && ev.target.closest(".persona[data-persona]");
    if (tarjeta && !(ev.relatedTarget && ev.relatedTarget.closest && ev.relatedTarget.closest(".persona[data-persona]"))) fijarHover(null);
  });
  // Clic en un carro: la narración salta a la última entrada de esa persona.
  cont.addEventListener("click", () => {
    if (!estado.hover) return;
    const nombre = estado.hover.nombre;
    const renglones = [...document.querySelectorAll(".narracion li")].filter((li) => li.textContent.includes(nombre));
    const ultimo = renglones[renglones.length - 1];
    if (ultimo) ultimo.scrollIntoView({ behavior: reducida.matches ? "auto" : "smooth", block: "nearest" });
  });

  reducida.addEventListener("change", () => { parallax.tx = 0; parallax.ty = 0; solicitar(); });

  // ---------- captura
  function capturarVistas() {
    if (!mundo.d || renderer.getContext().isContextLost()) return [];
    mundo.asentar(performance.now());
    const d = mundo.d;
    const vistas = [
      { nombre: "mesa", titulo: "Mesa de luz: las pilas de hojas por impresora, en el orden en que cada persona obtuvo la suya", vista: camaraCaptura("mesa", d) },
      { nombre: "nave", titulo: "La nave al final de la simulación", vista: camaraCaptura("nave", d) },
    ];
    const capturas = vistas.map((v) => Object.assign({ nombre: v.nombre, titulo: v.titulo }, capturar(renderer, mundo.escena, v.vista)));
    colocarCamara();
    renderer.render(mundo.escena, camara);   // misma tarea: nadie ve el cambio de tamaño
    return capturas;
  }
  let capturaProgramada = 0;
  function programarCapturaAnticipada() {
    clearTimeout(capturaProgramada);
    capturaProgramada = setTimeout(async () => {
      if (estado.modo !== "final") return;
      const paso = estado.ultimoI;
      const capturas = await decodificar(capturarVistas());
      capturas.paso = paso;
      if (estado.ultimoI === paso) estado.ultimaCaptura = capturas;
    }, 1200);
  }

  // Vuela a un capítulo y resuelve cuando la cámara llegó (para la coreografía del pliego).
  function volarA(capitulo) {
    estado.capituloForzado = capitulo;
    const dur = reducida.matches ? 220 : 650;
    encuadrar(dur);
    return new Promise((res) => setTimeout(res, dur + 40));
  }

  window.escena3d = Object.freeze({
    semilla,
    get estado() { return { modo: estado.modo, capitulo: estado.capitulo, paso: estado.ultimoI, degradacion: estado.nivelDegradacion }; },
    get ultimaCaptura() { return estado.ultimaCaptura; },
    get pose() { return estado.pose; },          // solo lectura: para las pruebas de verdad sincronizada
    volarA,
    liberarCamara() { estado.capituloForzado = null; encuadrar(); },
    async capturar() {
      const paso = estado.ultimoI;
      const capturas = await decodificar(capturarVistas());
      capturas.paso = paso;
      estado.ultimaCaptura = capturas;
      return capturas;
    },
    capturarSincrono() { return capturarVistas(); },
    irACapitulo(nombre) { estado.capituloScroll = nombre; encuadrar(); },
    verDesde(pos, mira) { estado.capituloForzado = "libre"; rig.ir({ pos, mira }, 0, null, performance.now()); solicitar(); },   // depuración
    renderizador: renderer,
  });

  redimensionar();
  encuadrar(0);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => { mundo.repintarRotulos(); solicitar(); }).catch(() => {});
  }
  document.dispatchEvent(new CustomEvent("escena:lista", { detail: { semilla } }));
}

arrancar();
