// Mundo: la nave de imprenta construida con primitivas e InstancedMesh (≤ 40 draw
// calls). Cada objeto codifica un concepto del enunciado: carro = persona,
// prensa = impresora, odómetro = int, tablero de ganchos = dict, rectángulo
// pintado = sección crítica, barrera + baliza = mutex, carril = fila FIFO,
// campana = notify_all, mesa de luz = veredicto. El azar solo toca la textura.

import * as THREE from "three";
import { Actor, Transitorio, CURVAS } from "./animacion.js";
import { crearRuido } from "./ruido.js";
import { SUELO } from "./disposicion.js";
import { zFilaMesa } from "./pose.js";
import { hexRgb } from "./tema.js";

const MAX = { carros: 21, hojas: 64, prensas: 11, fichas: 32, ganchos: 11, banderillasTablero: 11, banderillasMesa: 21 };

const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _p = new THREE.Vector3();
const _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color();
const CERO = new THREE.Matrix4().makeScale(0, 0, 0);

function rgb(hex) { return hexRgb(hex).map((x) => x / 255); }

export class Mundo {
  constructor({ tema, azar }) {
    this.tema = tema;
    this.azar = azar;
    this.escena = new THREE.Scene();
    this.escena.background = new THREE.Color(tema.mesa);
    this.transitorios = [];
    this.cargando = false;
    this.anclas = { carros: [], prensas: [], pilas: [], baliza: null, fantasma: null };
    this.d = null;
    this.ruidoGrueso = crearRuido(azar, 40);
    this.ruidoFino = crearRuido(azar, 180);
    this.fuente = tema.fuenteRotulo;

    this.materiales();
    this.luces();
    this.construirSuelo();
    this.construirPrensas();
    this.construirCarros();
    this.construirHojas();
    this.construirPupitre();
    this.construirBarreraYBaliza();
    this.construirMesaDeLuz();
    this.construirExtras();
  }

  // ------------------------------------------------------------ materiales y luces

  materiales() {
    const t = this.tema;
    const std = (color, extra) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: .6, metalness: .05 }, extra));
    this.mat = {
      maquina: std(t.maquina, { roughness: .45, metalness: .18 }),
      maquinaOscura: std(t.maquinaOscura, { roughness: .5, metalness: .2 }),
      acero: std(t.acero, { roughness: .5, metalness: .25 }),
      caucho: std(t.aceroOscuro, { roughness: .9 }),
      blanco: std("#ffffff", { roughness: .55 }),              // con color por instancia
      hoja: std("#ffffff", { roughness: .92, side: THREE.DoubleSide }),
      amarillo: std(t.amarillo, { roughness: .5 }),
      lampara: new THREE.MeshBasicMaterial({ color: "#ffffff" }),   // color por instancia (encendida/apagada)
      rojo: std(t.mal, { roughness: .6 }),
      papel: std(t.papel, { roughness: .9 }),
    };
  }

  luces() {
    // Una luz: lucernario neutro D50 (las cabinas de inspección son D50) + cielo tenue.
    const inclinacion = this.azar.entre(-6, 6) * Math.PI / 180;   // ±6° de lucernario (semilla)
    this.hemisferio = new THREE.HemisphereLight("#ffffff", this.tema.oscuro ? "#2a2d31" : "#c9cbc5", this.tema.oscuro ? 0.55 : 0.95);
    this.sol = new THREE.DirectionalLight(this.tema.oscuro ? "#ffe2b8" : "#fff9f0", this.tema.oscuro ? 1.7 : 2.1);
    this.sol.position.set(4 * Math.cos(inclinacion) + 4 * Math.sin(inclinacion), 9, 3 * Math.cos(inclinacion));
    this.sol.castShadow = true;
    this.sol.shadow.mapSize.set(2048, 2048);
    this.sol.shadow.camera.near = 1; this.sol.shadow.camera.far = 32;
    this.sol.shadow.camera.left = -10; this.sol.shadow.camera.right = 10;
    this.sol.shadow.camera.top = 10; this.sol.shadow.camera.bottom = -10;
    this.sol.shadow.bias = -0.0006;
    this.sol.shadow.normalBias = 0.02;
    this.escena.add(this.hemisferio, this.sol, this.sol.target);
  }

  // ------------------------------------------------------------ suelo pintado

  construirSuelo() {
    const W = 1024, H = 768;
    this.sueloBase = document.createElement("canvas"); this.sueloBase.width = W; this.sueloBase.height = H;
    this.sueloCanvas = document.createElement("canvas"); this.sueloCanvas.width = W; this.sueloCanvas.height = H;
    this.pintarHormigon();
    this.sueloTextura = new THREE.CanvasTexture(this.sueloCanvas);
    this.sueloTextura.colorSpace = THREE.SRGBColorSpace;
    this.sueloTextura.anisotropy = 4;
    const geo = new THREE.PlaneGeometry(SUELO.ancho, SUELO.fondo);
    geo.rotateX(-Math.PI / 2);
    this.suelo = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: this.sueloTextura, roughness: .95, metalness: 0 }));
    this.suelo.position.set(SUELO.x0 + SUELO.ancho / 2, 0, SUELO.z0 + SUELO.fondo / 2);
    this.suelo.receiveShadow = true;
    this.escena.add(this.suelo);
    // Pared del fondo con zócalo: cierra el cuadro y da escala.
    const pared = new THREE.Mesh(new THREE.BoxGeometry(SUELO.ancho, 3.8, 0.3), new THREE.MeshStandardMaterial({ color: this.tema.oscuro ? "#24282c" : "#dedfd9", roughness: .95 }));
    pared.position.set(SUELO.x0 + SUELO.ancho / 2, 1.9, -4.45);
    pared.receiveShadow = true;
    const zocalo = new THREE.Mesh(new THREE.BoxGeometry(SUELO.ancho, 0.55, 0.32), this.mat.maquinaOscura);
    zocalo.position.set(SUELO.x0 + SUELO.ancho / 2, 0.275, -4.45);
    const franja = new THREE.Mesh(new THREE.BoxGeometry(SUELO.ancho, 0.08, 0.33), this.mat.amarillo);
    franja.position.set(SUELO.x0 + SUELO.ancho / 2, 0.59, -4.45);
    this.escena.add(pared, zocalo, franja);
  }

  // Hormigón: moteado por ruido de valor, juntas de dilatación y rozaduras (todo sembrado).
  pintarHormigon() {
    const cv = this.sueloBase, ctx = cv.getContext("2d"), W = cv.width, H = cv.height;
    const base = hexRgb(this.tema.mesa);
    const img = ctx.createImageData(W, H);
    const datos = img.data;
    const amplitud = this.tema.oscuro ? 10 : 16;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const n = (this.ruidoGrueso(x / W, y / H) - .5) * amplitud + (this.ruidoFino(x / W, y / H) - .5) * amplitud * .6;
        const i = (y * W + x) * 4;
        datos[i] = base[0] + n; datos[i + 1] = base[1] + n; datos[i + 2] = base[2] + n * .9; datos[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const px = (x) => ((x - SUELO.x0) / SUELO.ancho) * W, pz = (z) => ((z - SUELO.z0) / SUELO.fondo) * H;
    ctx.strokeStyle = this.tema.oscuro ? "rgba(255,255,255,.07)" : "rgba(26,28,30,.16)";
    ctx.lineWidth = 2;
    for (let x = -8; x <= 8; x += 2) { ctx.beginPath(); ctx.moveTo(px(x) + this.azar.entre(-1, 1), 0); ctx.lineTo(px(x) + this.azar.entre(-1, 1), H); ctx.stroke(); }
    for (let z = -5; z <= 7; z += 2) { ctx.beginPath(); ctx.moveTo(0, pz(z) + this.azar.entre(-1, 1)); ctx.lineTo(W, pz(z) + this.azar.entre(-1, 1)); ctx.stroke(); }
    for (let k = 0; k < 40; k++) {
      ctx.strokeStyle = this.tema.oscuro ? `rgba(255,255,255,${this.azar.entre(.03, .07)})` : `rgba(26,28,30,${this.azar.entre(.05, .12)})`;
      ctx.lineWidth = this.azar.entre(.6, 1.8);
      const x = this.azar.entre(0, W), y = this.azar.entre(0, H), r = this.azar.entre(20, 140), a = this.azar.entre(0, 6.28);
      ctx.beginPath(); ctx.arc(x, y, r, a, a + this.azar.entre(.2, .9)); ctx.stroke();
    }
  }

  // Pintura de planta: rectángulo de la sección crítica, carril con puestos o línea
  // de "ESPERE AQUÍ", salpicaduras junto a las prensas. Se repinta al reconfigurar.
  pintarSuelo(d, { mutex, nPersonas }) {
    const cv = this.sueloCanvas, ctx = cv.getContext("2d"), W = cv.width, H = cv.height;
    const px = (x) => ((x - SUELO.x0) / SUELO.ancho) * W, pz = (z) => ((z - SUELO.z0) / SUELO.fondo) * H;
    const escala = W / SUELO.ancho;   // px por metro
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(this.sueloBase, 0, 0);
    const amarillo = this.tema.amarillo, oscuro = this.tema.oscuro;
    const tinta = oscuro ? "#d8d9d4" : "#2a2d30";
    const azarLocal = this.azarSuelo || (this.azarSuelo = this.azar);   // las salpicaduras cambian con N·P: aceptable

    // Salpicaduras de tinta y aceite junto a cada prensa.
    for (let k = 0; k < d.nPrensas; k++) {
      const p = d.prensa(k);
      for (let j = 0; j < 6; j++) {
        ctx.fillStyle = `rgba(${oscuro ? "0,0,0" : "40,44,46"},${azarLocal.entre(.08, .22)})`;
        ctx.beginPath();
        ctx.ellipse(px(p.x + azarLocal.entre(-.5, .5)), pz(p.z + azarLocal.entre(.3, 1.1)), azarLocal.entre(3, 11), azarLocal.entre(2, 7), azarLocal.entre(0, 3), 0, 6.283);
        ctx.fill();
      }
    }

    // Rectángulo pintado de la sección crítica: continuo con candado, discontinuo sin él.
    const r = d.rectangulo;
    ctx.strokeStyle = amarillo; ctx.lineWidth = 7; ctx.lineJoin = "miter";
    ctx.setLineDash(mutex ? [] : [22, 14]);
    ctx.strokeRect(px(r.x0), pz(r.z0), px(r.x1) - px(r.x0), pz(r.z1) - pz(r.z0));
    ctx.setLineDash([]);
    ctx.fillStyle = amarillo;
    ctx.font = `700 ${Math.round(.26 * escala)}px ${this.fuente}`;
    ctx.textBaseline = "top";
    ctx.fillText(mutex ? "SECCIÓN CRÍTICA · DE UNO EN UNO" : "SECCIÓN CRÍTICA · NADIE LA RESPETA", px(r.x0) + 10, pz(r.z0) + 8);

    if (mutex) {
      // Carril de cinta amarilla con puestos numerados (el número de turno es el puesto).
      const n = Math.max(3, nPersonas);
      const columnas = Math.ceil(n / 7);
      for (let col = 0; col < columnas; col++) {
        const enColumna = Math.min(7, n - col * 7);
        const x = d.puesto(col * 7 + 1).x;
        const zFin = d.puesto(col * 7 + enColumna).z - .4;
        ctx.strokeStyle = amarillo; ctx.lineWidth = 5;
        for (const lado of [-.34, .34]) { ctx.beginPath(); ctx.moveTo(px(x + lado), pz(d.carril.zInicio)); ctx.lineTo(px(x + lado), pz(zFin)); ctx.stroke(); }
        ctx.lineWidth = 3;
        ctx.font = `700 ${Math.round(.3 * escala)}px ${this.fuente}`;
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        for (let k = 0; k < enColumna; k++) {
          const z = d.puesto(col * 7 + k + 1).z;
          ctx.beginPath(); ctx.moveTo(px(x - .34), pz(z + .35)); ctx.lineTo(px(x + .34), pz(z + .35)); ctx.stroke();
          ctx.fillStyle = tinta;
          ctx.fillText(String(col * 7 + k + 1), px(x), pz(z + .2));
        }
      }
      ctx.textAlign = "left";
      ctx.fillStyle = amarillo;
      ctx.font = `700 ${Math.round(.22 * escala)}px ${this.fuente}`;
      ctx.textBaseline = "bottom";
      ctx.fillText("FILA DE TURNOS", px(d.carril.x - .34), pz(d.carril.zInicio + .36));
    } else {
      // Sin candado no hay fila: solo una línea para asomarse a preguntar.
      ctx.strokeStyle = amarillo; ctx.lineWidth = 5; ctx.setLineDash([16, 12]);
      ctx.beginPath(); ctx.moveTo(px(r.x0), pz(2.92)); ctx.lineTo(px(r.x1), pz(2.92)); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = amarillo; ctx.textBaseline = "top"; ctx.textAlign = "left";
      ctx.font = `700 ${Math.round(.24 * escala)}px ${this.fuente}`;
      ctx.fillText("ESPERE AQUÍ · VUELVA A PREGUNTAR", px(r.x0), pz(2.98));
    }

    // Puerta.
    ctx.fillStyle = amarillo; ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.font = `700 ${Math.round(.24 * escala)}px ${this.fuente}`;
    ctx.fillText("ENTRADA →", px(d.puerta.x - .3), pz(d.puerta.z - .55));
    ctx.textAlign = "left";
    this.sueloTextura.needsUpdate = true;
  }

  // ------------------------------------------------------------ prensas

  construirPrensas() {
    const n = MAX.prensas;
    const cuerpo = new THREE.BoxGeometry(0.9, 0.62, 0.7);
    const patas = new THREE.BoxGeometry(0.82, 0.19, 0.58);
    const rodillo = new THREE.CylinderGeometry(0.085, 0.085, 0.78, 20); rodillo.rotateZ(Math.PI / 2);
    const bandeja = new THREE.BoxGeometry(0.62, 0.02, 0.42);
    this.prensaCuerpo = new THREE.InstancedMesh(cuerpo, this.mat.maquina, n);
    this.prensaPatas = new THREE.InstancedMesh(patas, this.mat.maquinaOscura, n);
    this.prensaRodillos = new THREE.InstancedMesh(rodillo, this.mat.blanco, n * 3);
    this.prensaBandeja = new THREE.InstancedMesh(bandeja, this.mat.acero, n);
    for (const im of [this.prensaCuerpo, this.prensaPatas, this.prensaRodillos, this.prensaBandeja]) {
      im.castShadow = true; im.receiveShadow = true; im.count = n; im.frustumCulled = false;
      this.escena.add(im);
    }
    this.prensaCuerpo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, -2), 10);
    this.rodillos = Array.from({ length: n }, () => new Actor({ col: rgb(this.tema.acero) }));
    this.giroRodillos = 0;
    for (let k = 0; k < n * 3; k++) this.prensaRodillos.setColorAt(k, _c.set(this.tema.acero));
    // Prensa fantasma: contorno discontinuo cuando el contador cree que hay una de más.
    const bordes = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.9, 0.81, 0.7));
    this.fantasma = new THREE.LineSegments(bordes, new THREE.LineDashedMaterial({ color: this.tema.tenue, dashSize: .09, gapSize: .06 }));
    this.fantasma.computeLineDistances();
    this.fantasma.scale.setScalar(0.0001);
    this.escena.add(this.fantasma);
    this.fantasmaA = new Actor({ esc: 0 });
  }

  colocarPrensas(d) {
    const n = Math.min(MAX.prensas, d.nPrensas);
    for (let k = 0; k < MAX.prensas; k++) {
      if (k >= n) {
        this.prensaCuerpo.setMatrixAt(k, CERO); this.prensaPatas.setMatrixAt(k, CERO); this.prensaBandeja.setMatrixAt(k, CERO);
        for (let r = 0; r < 3; r++) this.prensaRodillos.setMatrixAt(k * 3 + r, CERO);
        continue;
      }
      const p = d.prensa(k);
      this.prensaCuerpo.setMatrixAt(k, _m.makeTranslation(p.x, 0.50, p.z));
      this.prensaPatas.setMatrixAt(k, _m.makeTranslation(p.x, 0.095, p.z));
      _m.compose(_p.set(p.x, 0.46, p.z + 0.62), _q.setFromEuler(_e.set(0.22, 0, 0)), _s.set(1, 1, 1));
      this.prensaBandeja.setMatrixAt(k, _m);
      for (let r = 0; r < 3; r++) this.prensaRodillos.setMatrixAt(k * 3 + r, _m.makeTranslation(p.x, 0.95, p.z - 0.18 + r * 0.18));
    }
    for (const im of [this.prensaCuerpo, this.prensaPatas, this.prensaRodillos, this.prensaBandeja]) im.instanceMatrix.needsUpdate = true;
    this.fantasma.position.set(d.fantasma.x, 0.405, d.fantasma.z);
    this.anclas.prensas = Array.from({ length: n }, (_, k) => { const p = d.prensa(k); return new THREE.Vector3(p.x, 1.28, p.z); });
    this.anclas.fantasma = new THREE.Vector3(d.fantasma.x, 1.1, d.fantasma.z);
  }

  // ------------------------------------------------------------ carros

  construirCarros() {
    const n = MAX.carros;
    const cuerpo = new THREE.BoxGeometry(0.5, 0.32, 0.36);
    const rueda = new THREE.CylinderGeometry(0.06, 0.06, 0.04, 14); rueda.rotateZ(Math.PI / 2);
    const lata = new THREE.CylinderGeometry(0.07, 0.07, 0.13, 18);
    const mastil = new THREE.BoxGeometry(0.02, 0.5, 0.02);
    const lampara = new THREE.SphereGeometry(0.038, 12, 10);
    this.carroCuerpo = new THREE.InstancedMesh(cuerpo, this.mat.acero, n);
    this.carroRuedas = new THREE.InstancedMesh(rueda, this.mat.caucho, n * 4);
    this.carroLatas = new THREE.InstancedMesh(lata, this.mat.blanco, n);
    this.carroMastil = new THREE.InstancedMesh(mastil, this.mat.caucho, n);
    this.carroLamparas = new THREE.InstancedMesh(lampara, this.mat.lampara, n);
    for (const im of [this.carroCuerpo, this.carroRuedas, this.carroLatas, this.carroMastil, this.carroLamparas]) {
      im.count = n; im.frustumCulled = false; this.escena.add(im);
    }
    this.carroCuerpo.castShadow = true;      // latas y ruedas no proyectan: dos llamadas menos en el pase de sombras
    this.carroCuerpo.receiveShadow = true;
    // El raycast de InstancedMesh usa una esfera envolvente que Three calcula una sola vez:
    // se fija una que cubre toda la nave para que el hover funcione dondequiera que esté el carro.
    this.carroCuerpo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 1), 14);
    this.carros = Array.from({ length: n }, () => new Actor({ pos: [0, 0, 0], rot: 0, esc: 0, lamp: 1 }));
    // Matrices locales de las piezas respecto al carro (frente = -z).
    this.piezasCarro = {
      cuerpo: new THREE.Matrix4().makeTranslation(0, 0.30, 0),
      ruedas: [[-0.2, 0.06, -0.14], [0.2, 0.06, -0.14], [-0.2, 0.06, 0.14], [0.2, 0.06, 0.14]].map(([x, y, z]) => new THREE.Matrix4().makeTranslation(x, y, z)),
      lata: new THREE.Matrix4().makeTranslation(0.15, 0.53, -0.08),
      mastil: new THREE.Matrix4().makeTranslation(-0.21, 0.71, 0.14),
      lampara: new THREE.Matrix4().makeTranslation(-0.21, 0.99, 0.14),
    };
    this.tintasCarro = Array.from({ length: n }, () => this.tema.acero);
    for (let k = 0; k < n; k++) { this.carroLatas.setColorAt(k, _c.set(this.tema.acero)); this.carroLamparas.setColorAt(k, _c.set(this.tema.lamparaApagada)); }
  }

  // ------------------------------------------------------------ hojas

  construirHojas() {
    const geo = new THREE.PlaneGeometry(0.3, 0.42);
    this.hojasMesh = new THREE.InstancedMesh(geo, this.mat.hoja, MAX.hojas);
    this.hojasMesh.count = MAX.hojas; this.hojasMesh.frustumCulled = false; this.hojasMesh.castShadow = true;
    this.escena.add(this.hojasMesh);
    this.hojas = Array.from({ length: MAX.hojas }, () => new Actor({ pos: [0, 0, 0], rot: [-Math.PI / 2, 0, 0], esc: 0, col: rgb(this.tema.papel) }));
    for (let j = 0; j < MAX.hojas; j++) this.hojasMesh.setColorAt(j, _c.set(this.tema.papel));
  }

  // ------------------------------------------------------------ pupitre: odómetro y tablero

  construirPupitre() {
    const g = new THREE.Group();
    this.pupitreGrupo = g;
    const cuerpo = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.95, 0.8), this.mat.maquinaOscura);
    cuerpo.position.y = 0.475; cuerpo.castShadow = true; cuerpo.receiveShadow = true;
    g.add(cuerpo);
    // Panel giratorio (cúbico, 0.76 de lado): frente = odómetro (int); cara derecha = tablero de ganchos (dict).
    this.panel = new THREE.Group();
    this.panel.position.y = 1.2;
    const caja = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.46, 0.76), this.mat.maquina);
    caja.castShadow = true;
    this.panel.add(caja);

    // Odómetro: dos ruedas de dígitos (textura de tira 0–9 con offset animado).
    const marco = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.27, 0.05), this.mat.caucho);
    marco.position.set(0, 0.02, 0.395);
    this.panel.add(marco);
    this.digitosCanvas = this.texturaDigitos();
    this.digitos = [1, 0].map((pos, i) => {
      const tex = new THREE.CanvasTexture(this.digitosCanvas);
      tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.ClampToEdgeWrapping; tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(1, 0.1);
      const plano = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.21), new THREE.MeshBasicMaterial({ map: tex }));
      plano.position.set(i === 0 ? -0.1 : 0.1, 0.02, 0.422);
      this.panel.add(plano);
      return tex;
    });
    const rotulo = this.texturaRotulo("IMPRESORAS LIBRES", 500, 70);
    const placaRotulo = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.07), new THREE.MeshBasicMaterial({ map: rotulo, transparent: true }));
    placaRotulo.position.set(0, -0.165, 0.385);
    this.panel.add(placaRotulo);
    this.odometro = new Actor({ d0: 0, d1: 0 });

    // Tablero de ganchos en la cara +x: un gancho por prensa; las fichas cuelgan debajo.
    this.tableroCanvas = document.createElement("canvas"); this.tableroCanvas.width = 740; this.tableroCanvas.height = 440;
    this.tableroTextura = new THREE.CanvasTexture(this.tableroCanvas);
    this.tableroTextura.colorSpace = THREE.SRGBColorSpace;
    const tablero = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.44), new THREE.MeshStandardMaterial({ map: this.tableroTextura, roughness: .9 }));
    tablero.rotation.y = Math.PI / 2;
    tablero.position.x = 0.382;
    this.panel.add(tablero);
    const gancho = new THREE.CylinderGeometry(0.012, 0.012, 0.06, 10); gancho.rotateZ(Math.PI / 2);
    this.ganchos = new THREE.InstancedMesh(gancho, this.mat.acero, MAX.ganchos);
    this.fichas = new THREE.InstancedMesh(new THREE.BoxGeometry(0.008, 0.13, 0.1), this.mat.blanco, MAX.fichas);   // fina en x: cuelga de cara
    this.banderillasTablero = new THREE.InstancedMesh(new THREE.BoxGeometry(0.012, 0.085, 0.06), this.mat.rojo, MAX.banderillasTablero);
    for (const im of [this.ganchos, this.fichas, this.banderillasTablero]) { im.frustumCulled = false; this.panel.add(im); }
    this.fichasA = Array.from({ length: MAX.fichas }, () => new Actor({ pos: [0, 0, 0], esc: 0, col: [1, 1, 1] }));
    for (let m = 0; m < MAX.fichas; m++) this.fichas.setColorAt(m, _c.set("#ffffff"));
    this.banderillasTableroA = Array.from({ length: MAX.banderillasTablero }, () => new Actor({ pos: [0, 0, 0], esc: 0 }));
    this.panelA = new Actor({ giro: 0 });
    g.add(this.panel);

    // Campana del pupitre (notify_all).
    this.campana = new THREE.Group();
    const cuerpoCampana = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.09, 16), this.mat.amarillo);
    cuerpoCampana.position.y = 0.045;
    const mango = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), this.mat.caucho);
    mango.position.y = 0.1;
    this.campana.add(cuerpoCampana, mango);
    this.campana.position.set(0.42, 0.95, 0.28);
    g.add(this.campana);
    this.campanaA = new Actor({ rot: 0 });
    this.escena.add(g);
  }

  texturaDigitos() {
    const cv = document.createElement("canvas"); cv.width = 128; cv.height = 1280;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = this.tema.oscuro ? "#dcdcd7" : "#fbfbf9"; ctx.fillRect(0, 0, 128, 1280);
    ctx.fillStyle = "#1a1c1e"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = `700 110px ${this.fuente}`;
    for (let d = 0; d < 10; d++) {
      const y = 1280 - (d + 0.5) * 128;    // la celda d se cuenta desde abajo (flipY)
      ctx.fillText(String(d), 64, y + 6);
      ctx.fillStyle = "rgba(26,28,30,.25)"; ctx.fillRect(0, 1280 - (d + 1) * 128, 128, 2); ctx.fillStyle = "#1a1c1e";
    }
    return cv;
  }

  texturaRotulo(texto, w, h) {
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = this.tema.amarillo; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#1a1c1e"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = `700 ${Math.round(h * .62)}px ${this.fuente}`;
    ctx.fillText(texto, w / 2, h / 2 + 2);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // Posiciones locales de los ganchos (en el panel) y rótulos del tablero.
  colocarTablero(impresoras, dict) {
    const n = dict ? Math.min(MAX.ganchos, impresoras.length) : 0;   // con el contador no hay nombres que colgar
    const cols = Math.min(6, Math.max(1, n)), filas = Math.ceil(n / cols);
    const W = 740, H = 440;
    const ctx = this.tableroCanvas.getContext("2d");
    ctx.fillStyle = this.tema.oscuro ? "#3a4043" : "#cfd3d0"; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = this.tema.amarillo; ctx.fillRect(0, 0, W, 48);
    ctx.fillStyle = "#1a1c1e"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = `700 30px ${this.fuente}`;
    ctx.fillText(dict ? "TABLERO · QUIÉN TIENE CADA IMPRESORA" : "CONTADOR · SIN REGISTRO DE NOMBRES", W / 2, 25);
    this.ganchosLocal = [];
    for (let k = 0; k < n; k++) {
      const col = k % cols, fila = Math.floor(k / cols);
      const u = ((col + 0.5) / cols) * W;
      const v = 48 + ((fila + 0.5) / filas) * (H - 48) - (filas > 1 ? 40 : 60);
      ctx.fillStyle = this.tema.oscuro ? "#ecebe7" : "#1a1c1e";
      ctx.font = `700 ${filas > 1 ? 26 : 34}px ${this.fuente}`;
      ctx.fillText(impresoras[k], u, v - (filas > 1 ? 22 : 30));
      // El plano mira a +x: su eje u crece hacia -z en el espacio del panel.
      const z = -((u / W) - 0.5) * 0.74;
      const y = 0.22 - (v / H) * 0.44;
      this.ganchosLocal.push({ y, z });
    }
    this.tableroTextura.needsUpdate = true;
    this.tableroFilas = filas;
    for (let k = 0; k < MAX.ganchos; k++) {
      if (k >= n) { this.ganchos.setMatrixAt(k, CERO); continue; }
      const { y, z } = this.ganchosLocal[k];
      this.ganchos.setMatrixAt(k, _m.makeTranslation(0.41, y, z));
    }
    this.ganchos.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------ barrera, baliza

  construirBarreraYBaliza() {
    this.barrera = new THREE.Group();
    const poste = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 1.0, 12), this.mat.caucho);
    poste.position.y = 0.5; poste.castShadow = true;
    this.pluma = new THREE.Group();
    this.pluma.position.y = 0.96;
    const brazo = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.05), new THREE.MeshStandardMaterial({ map: this.texturaFranjas(), roughness: .5 }));
    brazo.position.x = 1.1; brazo.castShadow = true;
    this.pluma.add(brazo);
    this.barrera.add(poste, this.pluma);
    this.escena.add(this.barrera);
    this.barreraA = new Actor({ ang: 1.35, esc: 1 });

    this.balizaGrupo = new THREE.Group();
    const posteB = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 1.3, 10), this.mat.caucho);
    posteB.position.y = 0.65;
    this.luzVerde = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.13, 16), new THREE.MeshStandardMaterial({ color: "#1f3a2a", emissive: this.tema.ok, emissiveIntensity: 0, roughness: .4 }));
    this.luzVerde.position.y = 1.38;
    this.luzAmbar = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.13, 16), new THREE.MeshStandardMaterial({ color: "#4a3c08", emissive: this.tema.amarillo, emissiveIntensity: 0, roughness: .4 }));
    this.luzAmbar.position.y = 1.54;
    this.balizaGrupo.add(posteB, this.luzVerde, this.luzAmbar);
    this.escena.add(this.balizaGrupo);
    this.balizaA = new Actor({ verde: 0, ambar: 0, esc: 1 });
  }

  texturaFranjas() {
    const cv = document.createElement("canvas"); cv.width = 440; cv.height = 16;
    const ctx = cv.getContext("2d");
    for (let x = 0; x < 440; x += 44) { ctx.fillStyle = (x / 44) % 2 ? "#1a1c1e" : this.tema.amarillo; ctx.fillRect(x, 0, 44, 16); }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // ------------------------------------------------------------ mesa de luz

  construirMesaDeLuz() {
    this.mesaGrupo = new THREE.Group();
    const faldon = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.72, 1.0), this.mat.maquinaOscura);
    faldon.position.y = 0.4; faldon.castShadow = true;
    const losa = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 1.1), this.mat.acero);
    losa.position.y = 0.81; losa.castShadow = true; losa.receiveShadow = true;
    this.reglaCanvas = document.createElement("canvas"); this.reglaCanvas.width = 1130; this.reglaCanvas.height = 605;
    this.reglaTextura = new THREE.CanvasTexture(this.reglaCanvas);
    this.reglaTextura.colorSpace = THREE.SRGBColorSpace; this.reglaTextura.anisotropy = 4;
    const tapaGeo = new THREE.PlaneGeometry(1.86, 1.06); tapaGeo.rotateX(-Math.PI / 2);
    this.tapa = new THREE.Mesh(tapaGeo, new THREE.MeshBasicMaterial({ map: this.reglaTextura }));
    this.tapa.position.y = 0.845;
    this.mesaGrupo.add(faldon, losa, this.tapa);
    this.escena.add(this.mesaGrupo);
    this.banderillasMesa = new THREE.InstancedMesh(new THREE.BoxGeometry(0.012, 0.11, 0.07), this.mat.rojo, MAX.banderillasMesa);
    this.banderillasMesa.frustumCulled = false;
    this.escena.add(this.banderillasMesa);
    this.banderillasMesaA = Array.from({ length: MAX.banderillasMesa }, () => new Actor({ pos: [0, 0, 0], esc: 0 }));
  }

  // Regla de acero grabada en ms (mismo eje que la línea de tiempo del DOM), filas por
  // prensa y, cuando hay pilas, su número de llegada: así la captura se explica sola.
  pintarRegla(ctx3d, pilas) {
    const cv = this.reglaCanvas, ctx = cv.getContext("2d"), W = cv.width, H = cv.height;
    ctx.fillStyle = this.tema.oscuro ? "#e8e9e4" : "#f7f8f4"; ctx.fillRect(0, 0, W, H);
    const m = this.d.mesa;
    const px = (x) => ((x - (m.x - 0.93)) / 1.86) * W;
    const pz = (z) => ((z - (m.z - 0.53)) / 1.06) * H;
    ctx.strokeStyle = "rgba(26,28,30,.18)"; ctx.lineWidth = 1;
    const filas = ctx3d ? ctx3d.impresoras.length : 1;
    for (let f = 0; f < filas; f++) {
      const z = zFilaMesa(ctx3d || { d: this.d }, f, filas);
      ctx.beginPath(); ctx.moveTo(px(m.reglaX0) - 20, pz(z)); ctx.lineTo(px(m.reglaX1) + 40, pz(z)); ctx.stroke();
      if (ctx3d && ctx3d.dict) {
        ctx.fillStyle = "#585d63"; ctx.font = `700 ${filas > 4 ? 15 : 20}px ${this.fuente}`; ctx.textAlign = "left"; ctx.textBaseline = "bottom";
        ctx.fillText(ctx3d.impresoras[f], px(m.reglaX0) - 44, pz(z) - 4);
      }
    }
    for (const p of pilas || []) {
      const z = zFilaMesa(ctx3d, p.fila, p.filas);
      const grande = p.filas <= 3;
      ctx.fillStyle = p.banderilla ? this.tema.mal : "#1a1c1e";
      ctx.font = `700 ${grande ? 30 : 20}px ${this.fuente}`; ctx.textAlign = "center"; ctx.textBaseline = "top";
      ctx.fillText(p.orden, px((p.x0 + p.x1) / 2), pz(z + (grande ? 0.19 : 0.12)));
      ctx.fillStyle = "#585d63"; ctx.font = `400 ${grande ? 15 : 12}px ${this.fuente}`;
      ctx.fillText(p.nombre, px((p.x0 + p.x1) / 2), pz(z + (grande ? 0.19 : 0.12)) + (grande ? 32 : 21));
    }
    this.pilasPintadas = JSON.stringify((pilas || []).map((p) => [p.nombre, p.banderilla]));
    // Regla: ticks "bonitos" según tMax.
    const tMax = ctx3d ? ctx3d.tMax : 100;
    const bruto = tMax / 8, pot = Math.pow(10, Math.floor(Math.log10(bruto)));
    const paso = [1, 2, 5, 10].map((k) => k * pot).find((k) => k >= bruto) || pot * 10;
    const yRegla = pz(m.z + 0.53) - 46;
    ctx.fillStyle = "#1a1c1e"; ctx.fillRect(px(m.reglaX0), yRegla, px(m.reglaX1) - px(m.reglaX0), 2);
    ctx.font = `500 17px ui-monospace, Menlo, monospace`; ctx.textAlign = "center"; ctx.textBaseline = "top";
    for (let t = 0; t <= tMax + 1e-6; t += paso) {
      const x = px(m.reglaX0 + (t / tMax) * (m.reglaX1 - m.reglaX0));
      ctx.fillRect(x - 1, yRegla - 10, 2, 12);
      ctx.fillText(`${Math.round(t)} ms`, x, yRegla + 8);
    }
    ctx.textAlign = "left"; ctx.font = `700 20px ${this.fuente}`; ctx.fillStyle = "#585d63";
    ctx.fillText("MESA DE LUZ · x = instante en que obtuvo la impresora · n.º = orden de llegada", px(m.reglaX0) - 44, 14);
    this.reglaTextura.needsUpdate = true;
  }

  // ------------------------------------------------------------ extras: rectángulo de choque

  construirExtras() {
    const cv = document.createElement("canvas"); cv.width = 440; cv.height = 330;
    const ctx = cv.getContext("2d");
    ctx.strokeStyle = this.tema.mal; ctx.lineWidth = 9;
    for (let x = -330; x < 440; x += 28) { ctx.beginPath(); ctx.moveTo(x, 330); ctx.lineTo(x + 330, 0); ctx.stroke(); }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.PlaneGeometry(2.2, 1.65); geo.rotateX(-Math.PI / 2);
    this.rayado = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false }));
    this.rayado.position.y = 0.012;
    this.escena.add(this.rayado);
    this.rayadoA = new Actor({ op: 0 });
  }

  // ------------------------------------------------------------ disposición

  // Recoloca lo estático al cambiar N, P o el candado.
  disponer(d, opciones) {
    this.d = d;
    this.ultimasOpciones = opciones;
    this.colocarPrensas(d);
    this.pintarSuelo(d, opciones);
    this.pupitreGrupo.position.set(d.pupitre.x, 0, d.pupitre.z);
    this.barrera.position.set(d.barrera.x, 0, d.barrera.z);
    this.balizaGrupo.position.set(d.baliza.x, 0, d.baliza.z);
    this.mesaGrupo.position.set(d.mesa.x, 0, d.mesa.z);
    this.rayado.position.set((d.rectangulo.x0 + d.rectangulo.x1) / 2, 0.012, (d.rectangulo.z0 + d.rectangulo.z1) / 2);
    this.colocarTablero(opciones.impresoras, opciones.dict);
    this.ctx3d = opciones.ctx || null;
    this.pintarRegla(this.ctx3d, []);
    this.anclas.baliza = new THREE.Vector3(d.baliza.x, 1.75, d.baliza.z);
  }

  // Lleva todo a su objetivo en seco (antes de capturar): sin tweens ni transitorios.
  asentar(ahora) {
    const todos = [...this.carros, ...this.hojas, ...this.rodillos, ...this.fichasA, ...this.banderillasTableroA, ...this.banderillasMesaA,
      this.odometro, this.panelA, this.barreraA, this.balizaA, this.rayadoA, this.fantasmaA, this.campanaA];
    for (const a of todos) a.ir(a.objetivo, 0, null, ahora);
    this.transitorios = [];
    this.parpadeoFila = null;
    this.campana.rotation.z = 0;
    this.escribirTodo();
  }

  // ------------------------------------------------------------ aplicar una pose

  aplicar(pose, { dur, resumen }, ahora) {
    const curva = CURVAS.vaiven;
    const ir = (actor, objetivo, curvaLocal) => actor.ir(objetivo, dur, curvaLocal || curva, ahora);

    pose.carros.forEach((c, k) => {
      if (k >= MAX.carros) return;
      ir(this.carros[k], { pos: [c.x, 0, c.z], rot: c.rot, esc: c.visible ? 1 : 0, lamp: c.lamp }, CURVAS.vaiven);
      this.tintasCarro[k] = c.tinta;
    });
    for (let k = pose.carros.length; k < MAX.carros; k++) ir(this.carros[k], { esc: 0 });
    this.anclas.carros = pose.carros.map((c) => ({ nombre: c.nombre, pos: new THREE.Vector3(c.x, 1.08, c.z), carro: c }));

    pose.hojas.forEach((h, j) => {
      if (j >= MAX.hojas) return;
      ir(this.hojas[j], { pos: [h.x, h.y, h.z], rot: [h.rx, h.ry, h.rz], esc: h.visible ? h.esc : 0, col: rgb(h.color) }, CURVAS.salida);
    });
    for (let j = pose.hojas.length; j < MAX.hojas; j++) ir(this.hojas[j], { esc: 0 });

    pose.prensas.forEach((p, k) => { if (k < MAX.prensas) ir(this.rodillos[k], { col: rgb(p.color || this.tema.acero) }); });

    // Pupitre
    ir(this.panelA, { giro: pose.pupitre.modo === "dict" ? Math.PI / 2 : 0 });
    if (pose.pupitre.modo === "int") {
      const v = Math.max(0, Math.min(99, pose.pupitre.valor || 0));
      const d0 = v % 10, d1 = Math.floor(v / 10);
      // Rueda hacia delante al pasar de 9 a 0 (y hacia atrás al restar).
      const actual0 = ((this.odometro.objetivo.d0 % 10) + 10) % 10;
      const salto = d0 - actual0;
      const destino0 = this.odometro.objetivo.d0 + (salto > 5 ? salto - 10 : salto < -5 ? salto + 10 : salto);
      ir(this.odometro, { d0: destino0, d1 });
    }
    const fichas = pose.pupitre.fichas || [];
    const dosFilas = (this.tableroFilas || 1) > 1;        // con 7–11 ganchos las fichas cuelgan más cortas y pequeñas
    fichas.forEach((f, m) => {
      if (m >= MAX.fichas || !this.ganchosLocal || !this.ganchosLocal[f.gancho]) return;
      const g = this.ganchosLocal[f.gancho];
      ir(this.fichasA[m], { pos: [0.416 + f.orden * 0.014, g.y - (dosFilas ? 0.065 : 0.1), g.z + f.orden * 0.012], esc: dosFilas ? 0.7 : 1, col: rgb(f.tinta) });
    });
    for (let m = fichas.length; m < MAX.fichas; m++) ir(this.fichasA[m], { esc: 0 });
    const bts = pose.pupitre.banderillas || [];
    bts.forEach((gancho, m) => {
      if (m >= MAX.banderillasTablero || !this.ganchosLocal[gancho]) return;
      const g = this.ganchosLocal[gancho];
      ir(this.banderillasTableroA[m], { pos: [0.425, g.y + 0.075, g.z + 0.055], esc: 1 });
    });
    for (let m = bts.length; m < MAX.banderillasTablero; m++) ir(this.banderillasTableroA[m], { esc: 0 });

    // Barrera y baliza
    ir(this.barreraA, { ang: pose.barrera.retirada ? 1.35 : (pose.barrera.abierta ? 1.35 : 0), esc: pose.barrera.retirada ? 0 : 1 });
    ir(this.balizaA, {
      verde: pose.baliza.encendida && !pose.baliza.ambar ? 1 : 0,
      ambar: pose.baliza.encendida && pose.baliza.ambar ? 1 : 0,
      esc: pose.baliza.encendida ? 1 : 0.0001,
    });

    // Rectángulo rayado: fuerte en el choque, huella tenue después.
    ir(this.rayadoA, { op: pose.rectangulo.rayado ? 0.7 : (pose.rectangulo.huella ? 0.22 : 0) }, CURVAS.salida);

    // Mesa de luz: banderillas en las pilas fuera de orden o mezcladas.
    const pilas = (pose.mesa.pilas || []).filter((p) => p.banderilla);
    pilas.forEach((p, m) => {
      if (m >= MAX.banderillasMesa) return;
      const ctxMesa = { d: this.d };
      ir(this.banderillasMesaA[m], { pos: [p.x1 + 0.08, this.d.mesa.alto + 0.07, zFilaMesa(ctxMesa, p.fila, p.filas) - 0.1], esc: 1 });
    });
    for (let m = pilas.length; m < MAX.banderillasMesa; m++) ir(this.banderillasMesaA[m], { esc: 0 });
    this.anclas.pilas = (pose.mesa.pilas || []).map((p) => ({
      pila: p, pos: new THREE.Vector3((p.x0 + p.x1) / 2, this.d.mesa.alto + 0.12, zFilaMesa({ d: this.d }, p.fila, p.filas) + 0.16),
    }));
    const clavePilas = JSON.stringify((pose.mesa.pilas || []).map((p) => [p.nombre, p.banderilla]));
    this.ultimasPilas = pose.mesa.pilas || [];
    if (this.ctx3d && clavePilas !== this.pilasPintadas) this.pintarRegla(this.ctx3d, pose.mesa.pilas);

    // Prensa fantasma
    ir(this.fantasmaA, { esc: pose.fantasma.visible ? 1 : 0 });

    // Transitorios (nunca en modo resumen: a 2× y 4× la escena resume, no miente).
    if (!resumen) {
      if (pose.campana) this.transitorios.push(new Transitorio(800, ahora, (t) => { this.campana.rotation.z = Math.sin(t * 22) * 0.35 * (1 - t); }));
      if (pose.parpadeo) {
        const dormidos = pose.carros.map((c, k) => (c.estado === "fila" ? k : -1)).filter((k) => k >= 0);
        this.transitorios.push(new Transitorio(700, ahora, (t) => { this.parpadeoFila = { k: dormidos, encendido: Math.floor(t * 6) % 2 === 0 && t < 1 }; }));
      }
      if (pose.choque) this.transitorios.push(new Transitorio(900, ahora, (t) => { this.rayado.material.opacity = Math.max(this.rayadoA.valor.op, 0.9 * (1 - t * t)); }));
    }
    this.escribirTodo();
  }

  // ------------------------------------------------------------ cada cuadro

  // Avanza actores y transitorios; devuelve true si hay que seguir renderizando.
  tick(ahora, dt) {
    let vivo = false;
    const todos = [...this.carros, ...this.hojas, ...this.rodillos, ...this.fichasA, ...this.banderillasTableroA, ...this.banderillasMesaA,
      this.odometro, this.panelA, this.barreraA, this.balizaA, this.rayadoA, this.fantasmaA, this.campanaA];
    for (const a of todos) if (a.avanzar(ahora)) vivo = true;
    this.parpadeoFila = null;
    this.transitorios = this.transitorios.filter((tr) => tr.avanzar(ahora));
    if (this.transitorios.length) vivo = true;
    if (this.cargando) { this.giroRodillos += dt * 4; vivo = true; }
    this.escribirTodo();
    return vivo;
  }

  escribirTodo() {
    // Carros y sus piezas
    for (let k = 0; k < MAX.carros; k++) {
      const v = this.carros[k].valor;
      if (v.esc < 0.001) {
        this.carroCuerpo.setMatrixAt(k, CERO); this.carroLatas.setMatrixAt(k, CERO); this.carroMastil.setMatrixAt(k, CERO); this.carroLamparas.setMatrixAt(k, CERO);
        for (let r = 0; r < 4; r++) this.carroRuedas.setMatrixAt(k * 4 + r, CERO);
        continue;
      }
      _m.compose(_p.set(v.pos[0], v.pos[1], v.pos[2]), _q.setFromEuler(_e.set(0, v.rot, 0)), _s.set(v.esc, v.esc, v.esc));
      this.carroCuerpo.setMatrixAt(k, _m2.multiplyMatrices(_m, this.piezasCarro.cuerpo));
      this.carroLatas.setMatrixAt(k, _m2.multiplyMatrices(_m, this.piezasCarro.lata));
      this.carroMastil.setMatrixAt(k, _m2.multiplyMatrices(_m, this.piezasCarro.mastil));
      this.carroLamparas.setMatrixAt(k, _m2.multiplyMatrices(_m, this.piezasCarro.lampara));
      for (let r = 0; r < 4; r++) this.carroRuedas.setMatrixAt(k * 4 + r, _m2.multiplyMatrices(_m, this.piezasCarro.ruedas[r]));
      this.carroLatas.setColorAt(k, _c.set(this.tintasCarro[k]));
      let encendida = v.lamp > 0.5;
      if (this.parpadeoFila && this.parpadeoFila.k.includes(k)) encendida = this.parpadeoFila.encendido;
      this.carroLamparas.setColorAt(k, _c.set(encendida ? this.tema.lamparaEncendida : this.tema.lamparaApagada));
    }
    for (const im of [this.carroCuerpo, this.carroRuedas, this.carroLatas, this.carroMastil, this.carroLamparas]) im.instanceMatrix.needsUpdate = true;
    this.carroLatas.instanceColor.needsUpdate = true;
    this.carroLamparas.instanceColor.needsUpdate = true;

    // Hojas
    for (let j = 0; j < MAX.hojas; j++) {
      const v = this.hojas[j].valor;
      if (v.esc < 0.001) { this.hojasMesh.setMatrixAt(j, CERO); continue; }
      _m.compose(_p.set(v.pos[0], v.pos[1], v.pos[2]), _q.setFromEuler(_e.set(v.rot[0], v.rot[1], v.rot[2])), _s.set(v.esc, v.esc, v.esc));
      this.hojasMesh.setMatrixAt(j, _m);
      this.hojasMesh.setColorAt(j, _c.setRGB(v.col[0], v.col[1], v.col[2], THREE.SRGBColorSpace));
    }
    this.hojasMesh.instanceMatrix.needsUpdate = true;
    this.hojasMesh.instanceColor.needsUpdate = true;

    // Rodillos: color de la tinta de quien imprime; giran al calentar.
    for (let k = 0; k < MAX.prensas; k++) {
      const v = this.rodillos[k].valor;
      for (let r = 0; r < 3; r++) this.prensaRodillos.setColorAt(k * 3 + r, _c.setRGB(v.col[0], v.col[1], v.col[2], THREE.SRGBColorSpace));
    }
    this.prensaRodillos.instanceColor.needsUpdate = true;
    if (this.cargando && this.d) {
      for (let k = 0; k < Math.min(MAX.prensas, this.d.nPrensas); k++) {
        const p = this.d.prensa(k);
        for (let r = 0; r < 3; r++) {
          _m.compose(_p.set(p.x, 0.95, p.z - 0.18 + r * 0.18), _q.setFromEuler(_e.set(this.giroRodillos * (r % 2 ? -1 : 1), 0, 0)), _s.set(1, 1, 1));
          this.prensaRodillos.setMatrixAt(k * 3 + r, _m);
        }
      }
      this.prensaRodillos.instanceMatrix.needsUpdate = true;
    }

    // Pupitre: panel, odómetro, fichas, banderillas
    this.panel.rotation.y = -this.panelA.valor.giro;
    this.digitos[0].offset.y = (((this.odometro.valor.d1 % 10) + 10) % 10) / 10;
    this.digitos[1].offset.y = (((this.odometro.valor.d0 % 10) + 10) % 10) / 10;
    for (let m = 0; m < MAX.fichas; m++) {
      const v = this.fichasA[m].valor;
      if (v.esc < 0.001) { this.fichas.setMatrixAt(m, CERO); continue; }
      this.fichas.setMatrixAt(m, _m.compose(_p.set(v.pos[0], v.pos[1], v.pos[2]), _q.identity(), _s.set(v.esc, v.esc, v.esc)));
      this.fichas.setColorAt(m, _c.setRGB(v.col[0], v.col[1], v.col[2], THREE.SRGBColorSpace));
    }
    this.fichas.instanceMatrix.needsUpdate = true;
    this.fichas.instanceColor.needsUpdate = true;
    for (let m = 0; m < MAX.banderillasTablero; m++) {
      const v = this.banderillasTableroA[m].valor;
      this.banderillasTablero.setMatrixAt(m, v.esc < 0.001 ? CERO : _m.compose(_p.set(v.pos[0], v.pos[1], v.pos[2]), _q.identity(), _s.set(v.esc, v.esc, v.esc)));
    }
    this.banderillasTablero.instanceMatrix.needsUpdate = true;
    for (let m = 0; m < MAX.banderillasMesa; m++) {
      const v = this.banderillasMesaA[m].valor;
      this.banderillasMesa.setMatrixAt(m, v.esc < 0.001 ? CERO : _m.compose(_p.set(v.pos[0], v.pos[1], v.pos[2]), _q.identity(), _s.set(v.esc, v.esc, v.esc)));
    }
    this.banderillasMesa.instanceMatrix.needsUpdate = true;

    // Barrera, baliza, rayado, fantasma, campana
    this.pluma.rotation.z = this.barreraA.valor.ang;
    const eb = Math.max(0.0001, this.barreraA.valor.esc);
    this.barrera.scale.set(eb, eb, eb);
    this.luzVerde.material.emissiveIntensity = this.balizaA.valor.verde * 1.6;
    this.luzVerde.material.color.set(this.balizaA.valor.verde > 0.5 ? this.tema.ok : "#1f3a2a");
    this.luzAmbar.material.emissiveIntensity = this.balizaA.valor.ambar * 1.6;
    this.luzAmbar.material.color.set(this.balizaA.valor.ambar > 0.5 ? this.tema.amarillo : "#4a3c08");
    const ebz = Math.max(0.0001, this.balizaA.valor.esc);
    this.balizaGrupo.scale.set(ebz, ebz, ebz);
    if (!this.transitorios.length) this.rayado.material.opacity = this.rayadoA.valor.op;
    const ef = Math.max(0.0001, this.fantasmaA.valor.esc);
    this.fantasma.scale.set(ef, ef, ef);
  }

  // Objetos sobre los que se puede pasar el ratón.
  objetosInteractivos() { return [this.carroCuerpo, this.prensaCuerpo]; }

  // Cuando la fuente de rótulos termina de cargar, se repintan las texturas con texto.
  repintarRotulos() {
    const nuevo = this.texturaDigitos();
    this.digitosCanvas.getContext("2d").drawImage(nuevo, 0, 0);
    for (const tex of this.digitos) tex.needsUpdate = true;
    if (this.d) {
      this.pintarSuelo(this.d, this.ultimasOpciones || { mutex: this.d.mutex, nPersonas: this.d.nPersonas });
      if (this.ultimasOpciones) this.colocarTablero(this.ultimasOpciones.impresoras, this.ultimasOpciones.dict);
      this.pintarRegla(this.ctx3d, this.ultimasPilas || []);
    }
  }

  // Degradación medida: primero las sombras, después la nitidez del suelo. Nada con significado se oculta.
  degradar(nivel) {
    if (nivel >= 1) { this.sol.castShadow = false; }
    if (nivel >= 2) { this.sueloTextura.anisotropy = 1; this.sueloTextura.needsUpdate = true; }
  }
}
