// Pruebas web de la escena 3D y del pliego impreso (playwright-core + chrome headless shell).
//
//   node tests/web/run.mjs [URL]          (por defecto http://127.0.0.1:5050; el servidor debe estar corriendo)
//
// Variables: PLAYWRIGHT_CORE (ruta del paquete playwright-core) y CHROME_SHELL (ejecutable).
// WebGL se obtiene por software (SwiftShader); si no está disponible, las pruebas que lo
// necesitan se marcan como omitidas y el resto sigue.

import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const RUTA_PW = process.env.PLAYWRIGHT_CORE || "/Volumes/ssdxavier/dev/sri-electron-app/node_modules/playwright-core";
const SHELL = process.env.CHROME_SHELL || `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const URL = process.argv[2] || "http://127.0.0.1:5050";
const { chromium } = require(RUTA_PW);

const resultados = [];
function registrar(nombre, ok, detalle, omitida) {
  resultados.push({ nombre, ok, detalle, omitida });
  console.log(`${omitida ? "○" : ok ? "✓" : "✗"} ${nombre}${detalle ? ` — ${detalle}` : ""}`);
}

async function prueba(nombre, fn) {
  try {
    const salida = await fn();
    if (salida && salida.omitida) registrar(nombre, true, salida.detalle, true);
    else registrar(nombre, true, salida && salida.detalle);
  } catch (e) {
    registrar(nombre, false, e.message.split("\n")[0]);
  }
}

function afirmar(cond, mensaje) { if (!cond) throw new Error(mensaje); }

async function nuevaPagina(browser, opciones = {}) {
  const contexto = await browser.newContext(Object.assign({ viewport: { width: 1440, height: 900 } }, opciones.contexto || {}));
  if (opciones.sinWebGL) {
    await contexto.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (tipo, ...resto) {
        if (String(tipo).startsWith("webgl")) return null;
        return original.call(this, tipo, ...resto);
      };
    });
  }
  const page = await contexto.newPage();
  const errores = [];
  const externas = [];
  page.on("pageerror", (e) => errores.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errores.push("console: " + m.text()); });
  page.on("request", (r) => { const u = r.url(); if (!u.startsWith(URL) && !u.startsWith("data:") && !u.startsWith("blob:")) externas.push(u); });
  await page.addInitScript(() => { window.__impresiones = 0; window.print = () => { window.__impresiones++; }; });
  return { page, contexto, errores, externas };
}

async function esperarSimulacion(page) {
  await page.waitForSelector("#boton-simular:disabled", { timeout: 10000 }).catch(() => {});
  await page.waitForSelector("#boton-simular:not(:disabled)", { timeout: 90000 });
  await page.waitForSelector("#resultado:not([hidden]) .narracion li", { timeout: 90000 });
  const play = page.locator('[data-accion="play"]');
  if ((await play.textContent()).includes("Pausar")) await play.click();
}

const conEscena = (page) => page.evaluate(() => document.documentElement.classList.contains("con-escena") && Boolean(window.escena3d));

(async () => {
  afirmar(existsSync(SHELL), `No existe el navegador en ${SHELL}`);
  const browser = await chromium.launch({
    executablePath: SHELL,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl"],
  });

  // ---------- T1 humo: sin errores, sin peticiones externas salvo el CDN de Three (si no está vendorizado)
  await prueba("T1 humo: carga sin errores y sin peticiones externas", async () => {
    const { page, contexto, errores, externas } = await nuevaPagina(browser);
    await page.goto(URL + "/?tirada=42");
    await page.waitForTimeout(1500);
    const local = await page.evaluate(() => window.THREE_LOCAL === true);
    const permitidas = local ? [] : externas.filter((u) => u.includes("cdn.jsdelivr.net/npm/three@"));
    const indebidas = externas.filter((u) => !permitidas.includes(u));
    afirmar(errores.length === 0, "errores JS: " + errores.join(" | "));
    afirmar(indebidas.length === 0, "peticiones externas: " + indebidas.join(", "));
    await contexto.close();
    return { detalle: local ? "Three.js vendorizado, cero peticiones externas" : "Three.js desde CDN (ejecuta scripts/vendorizar.sh para la demo sin red)" };
  });

  // ---------- T2 configuración reactiva
  await prueba("T2 configuración reactiva: la escena sigue al formulario", async () => {
    const { page, contexto, errores } = await nuevaPagina(browser);
    await page.goto(URL + "/?tirada=42");
    await page.waitForTimeout(1200);
    if (!(await conEscena(page))) { await contexto.close(); return { omitida: true, detalle: "sin WebGL en este navegador" }; }
    const leer = () => page.evaluate(() => { const p = window.escena3d.pose; return { modo: p.pupitre.modo, carros: p.carros.length, prensas: p.prensas.length, barrera: p.barrera.retirada, baliza: p.baliza.encendida }; });
    const a = await leer();
    afirmar(a.modo === "int" && a.carros === 2 && a.prensas === 1 && a.barrera === true, "pose inicial: " + JSON.stringify(a));
    await page.locator('input[name="tipo"][value="complejo"]').check({ force: true });
    await page.locator('input[name="mutex"][value="mutex"]').check({ force: true });
    await page.locator('.mas[data-campo="usuarios"]').click();
    await page.locator('.mas[data-campo="impresoras_libres"]').click();
    await page.waitForTimeout(300);
    const b = await leer();
    afirmar(b.modo === "dict" && b.carros === 4 && b.prensas === 3 && b.barrera === false && b.baliza === true, "pose tras cambiar: " + JSON.stringify(b));
    afirmar(errores.length === 0, "errores JS: " + errores.join(" | "));
    await contexto.close();
    return { detalle: "int→dict, 2→3 personas (+Pedro), 1→2 prensas (+IMP-1), barrera y baliza" };
  });

  // ---------- T3 verdad sincronizada (la prueba clave)
  await prueba("T3 verdad sincronizada: en cada paso la escena = las tarjetas", async () => {
    const { page, contexto, errores } = await nuevaPagina(browser);
    await page.goto(URL + "/?tirada=42");
    await page.waitForTimeout(1000);
    if (!(await conEscena(page))) { await contexto.close(); return { omitida: true, detalle: "sin WebGL en este navegador" }; }
    let comprobados = 0;
    for (const preajuste of ["fila", "choque-devolver", "choque-tomar"]) {
      await page.locator(`[data-preajuste="${preajuste}"]`).click();
      await esperarSimulacion(page);
      const total = await page.evaluate(() => window.appImpresoras.estadoReproductor().pasos.length);
      for (let i = 0; i < total; i++) {
        const dif = await page.evaluate((i) => {
          window.appImpresoras.irAlPaso(i);
          const pose = window.escena3d.pose;
          const r = window.appImpresoras.estadoReproductor().r;
          const difs = [];
          for (const c of pose.carros) {
            const tarjeta = document.querySelector(`.persona[data-persona="${CSS.escape(c.nombre)}"]`);
            const clases = [...tarjeta.classList].filter((k) => k.startsWith("estado-")).map((k) => k.slice(7));
            if (!clases.includes(c.estado)) difs.push(`${c.nombre}: escena=${c.estado} tarjeta=${clases}`);
            if (c.enConflicto !== tarjeta.classList.contains("conflicto")) difs.push(`${c.nombre}: conflicto`);
          }
          if (r.tipo === "basico") {
            const n = Number(document.querySelector(".contador-numero").textContent);
            if (n !== pose.pupitre.valor) difs.push(`odómetro ${pose.pupitre.valor} ≠ contador ${n}`);
          } else {
            const fichas = pose.pupitre.fichas.filter((f) => f.orden === 0).map((f) => f.nombre).sort();
            const dom = [...document.querySelectorAll(".impresora:not(.libre) strong")].map((s) => s.textContent);
            const anotados = [...document.querySelectorAll(".impresora:not(.libre)")].map((el) => el.querySelector("span:last-child").textContent.replace("la tiene ", "")).sort();
            if (JSON.stringify(fichas) !== JSON.stringify(anotados)) difs.push(`fichas ${fichas} ≠ registro ${anotados} (${dom})`);
          }
          if (r.mutex) {
            const fila = [...document.querySelectorAll(".ficha-fila")].map((f) => f.textContent.replace(/^\d+\.\s*/, ""));
            const enFila = pose.carros.filter((c) => c.estado === "fila").map((c) => c.nombre);
            const porPuesto = enFila.slice().sort((a, b) => fila.indexOf(a) - fila.indexOf(b));
            if (JSON.stringify(porPuesto) !== JSON.stringify(fila)) difs.push(`fila escena ${enFila} ≠ DOM ${fila}`);
            const candado = document.querySelector(".candado").textContent;
            const ocupado = candado.includes("ocupado");
            if (ocupado !== pose.baliza.ambar) difs.push(`baliza ámbar=${pose.baliza.ambar} candado="${candado}"`);
            if (ocupado && !candado.includes(pose.baliza.nombre)) difs.push(`baliza ${pose.baliza.nombre} ≠ ${candado}`);
          }
          return difs;
        }, i);
        afirmar(dif.length === 0, `${preajuste}, paso ${i + 1}: ${dif.join("; ")}`);
        comprobados++;
      }
    }
    afirmar(errores.length === 0, "errores JS: " + errores.join(" | "));
    await contexto.close();
    return { detalle: `${comprobados} pasos comparados en 3 escenarios` };
  });

  // ---------- T4 captura
  await prueba("T4 captura: dos vistas a 2× en la misma tarea", async () => {
    const { page, contexto } = await nuevaPagina(browser);
    await page.goto(URL + "/?tirada=42");
    await page.waitForTimeout(1000);
    if (!(await conEscena(page))) { await contexto.close(); return { omitida: true, detalle: "sin WebGL en este navegador" }; }
    await page.locator('[data-preajuste="fila"]').click();
    await esperarSimulacion(page);
    await page.evaluate(() => window.appImpresoras.irAlPaso(999));
    const info = await page.evaluate(async () => {
      const c = await window.escena3d.capturar();
      return c.map((x) => ({ nombre: x.nombre, ancho: x.ancho, alto: x.alto, bytes: x.url.length, png: x.url.startsWith("data:image/png") }));
    });
    afirmar(info.length === 2 && info.every((x) => x.png && x.bytes > 20000 && x.ancho >= 960), JSON.stringify(info));
    await contexto.close();
    return { detalle: info.map((x) => `${x.nombre} ${x.ancho}×${x.alto}`).join(", ") };
  });

  // ---------- T5 impresión coreografiada
  await prueba("T5 Paso 4: coreografía, diálogo accesible, print una vez y PDF de 3+ páginas", async () => {
    const { page, contexto, errores } = await nuevaPagina(browser);
    await page.goto(URL + "/?tirada=42");
    await page.waitForTimeout(1000);
    await page.locator('[data-preajuste="fila"]').click();
    await esperarSimulacion(page);
    await page.evaluate(() => window.appImpresoras.irAlPaso(999));
    await page.locator("[data-imprimir]").click();
    await page.waitForFunction(() => window.__impresiones === 1, null, { timeout: 15000 });
    const estado = await page.evaluate(() => ({
      hojas: document.querySelectorAll("#pliego-impresion .hoja").length,
      rol: document.getElementById("pliego-impresion").getAttribute("role"),
      modal: document.getElementById("pliego-impresion").getAttribute("aria-modal"),
      estado: document.querySelector(".pliego-estado").textContent,
      foco: document.activeElement && document.activeElement.dataset.pliego,
      inert: document.querySelector(".pagina").inert,
      titulo: document.getElementById("pliego-titulo").textContent,
      imagenes: [...document.querySelectorAll("#pliego-impresion img")].filter((i) => i.complete && i.naturalWidth > 0).length,
    }));
    afirmar(estado.hojas >= 3 && estado.rol === "dialog" && estado.modal === "true" && estado.inert === true, JSON.stringify(estado));
    afirmar(estado.estado.startsWith("Pliego listo") && estado.foco === "imprimir", JSON.stringify(estado));
    afirmar(estado.imagenes >= 1 || !(await conEscena(page)), "faltan imágenes decodificadas");
    await page.emulateMedia({ media: "print" });
    const pdf = await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
    const paginas = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;
    const ruta = join(tmpdir(), "orden-de-trabajo.pdf");
    writeFileSync(ruta, pdf);
    afirmar(paginas >= 3, `el PDF tiene ${paginas} páginas`);
    await page.emulateMedia({ media: "screen" });
    await page.keyboard.press("Escape");
    const cerrado = await page.evaluate(() => document.getElementById("pliego-impresion").hidden && !document.querySelector(".pagina").inert);
    afirmar(cerrado, "Escape no cerró el diálogo");
    afirmar(errores.length === 0, "errores JS: " + errores.join(" | "));
    await contexto.close();
    return { detalle: `${estado.hojas} hojas, PDF de ${paginas} páginas en ${ruta}` };
  });

  // ---------- T6 Cmd+P directo (beforeprint sin pasar por el botón)
  await prueba("T6 Cmd+P directo: beforeprint construye el pliego en seco y afterprint lo retira", async () => {
    const { page, contexto, errores } = await nuevaPagina(browser);
    await page.goto(URL + "/?tirada=42");
    await page.waitForTimeout(1000);
    await page.locator('[data-preajuste="choque-tomar"]').click();
    await esperarSimulacion(page);
    await page.evaluate(() => window.appImpresoras.irAlPaso(3));
    const durante = await page.evaluate(() => {
      window.dispatchEvent(new Event("beforeprint"));
      const d = document.getElementById("pliego-impresion");
      return { visible: d && !d.hidden, hojas: d ? d.querySelectorAll(".hoja").length : 0, nota: d ? d.querySelector(".doc-colofon").textContent : "" };
    });
    afirmar(durante.visible && durante.hojas >= 3 && /captura en el paso \d+ de \d+/.test(durante.nota), JSON.stringify(durante));
    const despues = await page.evaluate(() => { window.dispatchEvent(new Event("afterprint")); return document.getElementById("pliego-impresion").hidden; });
    afirmar(despues === true, "afterprint no cerró el pliego");
    afirmar(errores.length === 0, "errores JS: " + errores.join(" | "));
    await contexto.close();
    return { detalle: durante.nota.match(/captura en el paso \d+ de \d+/)[0] };
  });

  // ---------- T7 movimiento reducido
  await prueba("T7 prefers-reduced-motion: funciona, sin errores, transiciones cortas", async () => {
    const { page, contexto, errores } = await nuevaPagina(browser, { contexto: { reducedMotion: "reduce" } });
    await page.goto(URL + "/?tirada=42");
    await page.waitForTimeout(800);
    await page.locator('[data-preajuste="fila"]').click();
    await esperarSimulacion(page);
    const t0 = Date.now();
    await page.locator("[data-imprimir]").click();
    await page.waitForFunction(() => window.__impresiones === 1, null, { timeout: 15000 });
    const ms = Date.now() - t0;
    const rapido = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--rapido").trim());
    afirmar(rapido === "120ms", "la variable --rapido no se redujo: " + rapido);
    afirmar(errores.length === 0, "errores JS: " + errores.join(" | "));
    await contexto.close();
    return { detalle: `pliego listo en ${ms} ms con movimiento reducido` };
  });

  // ---------- T8 sin WebGL
  await prueba("T8 sin WebGL: la página funciona como siempre", async () => {
    const { page, contexto, errores } = await nuevaPagina(browser, { sinWebGL: true });
    await page.goto(URL + "/?tirada=42");
    await page.waitForTimeout(800);
    const sinEscena = await page.evaluate(() => !document.documentElement.classList.contains("con-escena") && !window.escena3d && getComputedStyle(document.getElementById("escena3d-anclaje")).display === "none");
    afirmar(sinEscena, "la escena se activó sin WebGL");
    await page.locator('[data-preajuste="choque-tomar"]').click();
    await esperarSimulacion(page);
    await page.locator("[data-imprimir]").click();
    await page.waitForFunction(() => window.__impresiones === 1, null, { timeout: 15000 });
    const hojas = await page.evaluate(() => document.querySelectorAll("#pliego-impresion .hoja").length);
    afirmar(hojas >= 3, "el pliego no se construyó sin WebGL");
    afirmar(errores.length === 0, "errores JS: " + errores.join(" | "));
    await contexto.close();
    return { detalle: "simulación y pliego sin escena (con aviso de captura ausente)" };
  });

  // ---------- T9 ?3d=0
  await prueba("T9 ?3d=0: salida de emergencia, página intacta", async () => {
    const { page, contexto, errores } = await nuevaPagina(browser);
    await page.goto(URL + "/?3d=0");
    await page.waitForTimeout(800);
    const sinEscena = await page.evaluate(() => !document.documentElement.classList.contains("con-escena") && !window.escena3d);
    afirmar(sinEscena, "la escena se activó con ?3d=0");
    await page.locator('[data-preajuste="fila"]').click();
    await esperarSimulacion(page);
    await page.evaluate(() => window.appImpresoras.irAlPaso(999));
    const pasos = await page.locator(".narracion li").count();
    afirmar(pasos > 5, "la simulación no se reprodujo");
    afirmar(errores.length === 0, "errores JS: " + errores.join(" | "));
    await contexto.close();
    return { detalle: `${pasos} pasos narrados sin escena` };
  });

  // ---------- T10 tema oscuro en pantalla, claro en papel
  await prueba("T10 turno de noche en pantalla, papel claro al imprimir", async () => {
    const { page, contexto } = await nuevaPagina(browser, { contexto: { colorScheme: "dark" } });
    await page.goto(URL + "/?tirada=42");
    await page.waitForTimeout(800);
    const oscuro = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    afirmar(oscuro === "rgb(21, 23, 26)", "fondo oscuro inesperado: " + oscuro);
    await page.emulateMedia({ media: "print" });
    const papel = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    afirmar(papel === "rgb(255, 255, 255)", "fondo al imprimir: " + papel);
    await contexto.close();
    return { detalle: `${oscuro} → ${papel}` };
  });

  // ---------- T11 determinismo por semilla
  await prueba("T11 determinismo: ?tirada fija la semilla y la pose no depende del azar", async () => {
    const leer = async () => {
      const { page, contexto } = await nuevaPagina(browser);
      await page.goto(URL + "/?tirada=K7");
      await page.waitForTimeout(800);
      if (!(await conEscena(page))) { await contexto.close(); return null; }
      const datos = await page.evaluate(() => ({ semilla: window.escena3d.semilla, pose: JSON.stringify(window.escena3d.pose.carros.map((c) => [c.nombre, c.x, c.z])) }));
      await contexto.close();
      return datos;
    };
    const a = await leer(), b = await leer();
    if (!a) return { omitida: true, detalle: "sin WebGL en este navegador" };
    afirmar(a.semilla === "K7" && b.semilla === "K7", "semilla: " + a.semilla);
    afirmar(a.pose === b.pose, "la pose cambió entre dos cargas");
    return { detalle: "semilla K7, carros en el mismo sitio" };
  });

  // ---------- T12 móvil
  await prueba("T12 móvil 375 px: sin desplazamiento horizontal", async () => {
    const { page, contexto, errores } = await nuevaPagina(browser, { contexto: { viewport: { width: 375, height: 812 } } });
    await page.goto(URL + "/?tirada=42");
    await page.waitForTimeout(1000);
    await page.locator('[data-preajuste="fila"]').click();
    await esperarSimulacion(page);
    const ancho = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, ventana: window.innerWidth }));
    afirmar(ancho.scroll <= ancho.ventana, `scrollWidth ${ancho.scroll} > ${ancho.ventana}`);
    afirmar(errores.length === 0, "errores JS: " + errores.join(" | "));
    await contexto.close();
    return { detalle: `scrollWidth ${ancho.scroll} / ${ancho.ventana}` };
  });

  // ---------- T13 Cmd+P sin simulación: la página se imprime con sus reglas mínimas (nunca en blanco)
  await prueba("T13 Cmd+P sin simulación: no se oculta la página", async () => {
    const { page, contexto, errores } = await nuevaPagina(browser);
    await page.goto(URL + "/?tirada=42");
    await page.waitForTimeout(800);
    await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
    await page.emulateMedia({ media: "print" });
    const visible = await page.evaluate(() => ({
      formulario: getComputedStyle(document.getElementById("formulario")).display !== "none",
      titulo: getComputedStyle(document.querySelector("h1")).display !== "none",
      pliego: !document.getElementById("pliego-impresion") || getComputedStyle(document.getElementById("pliego-impresion")).display === "none",
    }));
    afirmar(visible.formulario && visible.titulo && visible.pliego, JSON.stringify(visible));
    afirmar(errores.length === 0, "errores JS: " + errores.join(" | "));
    await contexto.close();
    return { detalle: "formulario y título visibles, sin pliego" };
  });

  // ---------- T14 cancelar durante el ensamblado: no se imprime
  await prueba("T14 Escape durante el ensamblado: no se llama a print", async () => {
    const { page, contexto, errores } = await nuevaPagina(browser);
    await page.goto(URL + "/?tirada=42");
    await page.waitForTimeout(800);
    await page.locator('[data-preajuste="choque-tomar"]').click();
    await esperarSimulacion(page);
    await page.locator("[data-imprimir]").click();
    await page.waitForTimeout(250);
    await page.keyboard.press("Escape");          // antes de que el diálogo exista o mientras se ensambla
    await page.waitForTimeout(600);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(3500);
    const estado = await page.evaluate(() => ({
      impresiones: window.__impresiones,
      abierto: Boolean(document.getElementById("pliego-impresion")) && !document.getElementById("pliego-impresion").hidden,
      activo: document.documentElement.classList.contains("pliego-activo"),
      imprimiendo: document.documentElement.classList.contains("imprimiendo"),
    }));
    afirmar(estado.impresiones === 0 && !estado.abierto && !estado.activo && !estado.imprimiendo, JSON.stringify(estado));
    // Después de cancelar, volver a pedirlo debe funcionar.
    await page.locator("[data-imprimir]").click();
    await page.waitForFunction(() => window.__impresiones === 1, null, { timeout: 15000 });
    afirmar(errores.length === 0, "errores JS: " + errores.join(" | "));
    await contexto.close();
    return { detalle: "cancelado sin imprimir; el segundo intento imprime una vez" };
  });

  // ---------- T15 error del servidor con una simulación cargada: la escena sigue a las tarjetas
  await prueba("T15 error del servidor con reproductor vivo: la escena no vuelve a configuración", async () => {
    const { page, contexto, errores } = await nuevaPagina(browser);
    await page.goto(URL + "/?tirada=42");
    await page.waitForTimeout(800);
    if (!(await conEscena(page))) { await contexto.close(); return { omitida: true, detalle: "sin WebGL en este navegador" }; }
    await page.locator('[data-preajuste="fila"]').click();
    await esperarSimulacion(page);
    await page.evaluate(() => window.appImpresoras.irAlPaso(5));
    await page.route("**/api/simular", (ruta) => ruta.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "boom" }) }));
    await page.locator("#boton-simular").click();
    await page.waitForSelector("#error:not([hidden])", { timeout: 10000 });
    await page.waitForTimeout(400);
    const antes = await page.evaluate(() => ({ modo: window.escena3d.estado.modo, paso: window.escena3d.pose.paso, aviso: document.querySelector(".escena-aviso").textContent }));
    afirmar(antes.modo !== "configurando" && antes.paso !== "configuracion", "tras el error: " + JSON.stringify(antes));
    afirmar(!antes.aviso.includes("Simulando"), "el aviso de carga no se retiró: " + antes.aviso);
    const dif = await page.evaluate(() => {
      window.appImpresoras.irAlPaso(9);
      const pose = window.escena3d.pose;
      return pose.carros.filter((c) => !document.querySelector(`.persona[data-persona="${CSS.escape(c.nombre)}"]`).classList.contains("estado-" + c.estado)).map((c) => c.nombre);
    });
    afirmar(dif.length === 0, "desincronizados tras el error: " + dif.join(", "));
    const reales = errores.filter((e) => !e.includes("Failed to load resource"));   // el 400 simulado no es un error de la página
    afirmar(reales.length === 0, "errores JS: " + reales.join(" | "));
    await contexto.close();
    return { detalle: "la escena siguió el paso 9 tras un 400 del servidor" };
  });

  // ---------- T16 «Imprimir ahora» durante el ensamblado: una sola impresión
  await prueba("T16 Imprimir ahora durante el ensamblado: imprime una sola vez", async () => {
    const { page, contexto, errores } = await nuevaPagina(browser);
    await page.goto(URL + "/?tirada=42");
    await page.waitForTimeout(800);
    await page.locator('[data-preajuste="choque-tomar"]').click();
    await esperarSimulacion(page);
    await page.locator("[data-imprimir]").click();
    await page.waitForSelector("#pliego-impresion:not([hidden])", { timeout: 15000 });
    await page.locator('[data-pliego="imprimir"]').click();
    await page.waitForFunction(() => window.__impresiones >= 1, null, { timeout: 15000 });
    await page.waitForTimeout(3000);
    const estado = await page.evaluate(() => ({ impresiones: window.__impresiones, saltar: getComputedStyle(document.querySelector('[data-pliego="saltar"]')).display, texto: document.querySelector(".pliego-estado").textContent }));
    afirmar(estado.impresiones === 1 && estado.saltar === "none", JSON.stringify(estado));
    afirmar(errores.length === 0, "errores JS: " + errores.join(" | "));
    await contexto.close();
    return { detalle: `${estado.texto}; «Saltar» oculto al terminar` };
  });

  await browser.close();
  const fallidas = resultados.filter((r) => !r.ok);
  const omitidas = resultados.filter((r) => r.omitida);
  console.log(`\n${resultados.length - fallidas.length - omitidas.length} pasaron · ${fallidas.length} fallaron · ${omitidas.length} omitidas`);
  process.exit(fallidas.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
