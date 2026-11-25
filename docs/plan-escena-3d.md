# Plan: escena 3D reactiva e impresión coreografiada

**Estado:** propuesta para aprobar antes de escribir código. Fecha: 25/11/2026. Demo: 26/11/2026.

## 0. Resumen

Se añade a la página actual una **escena Three.js** que reacciona a cada paso (los tres pasos de configuración y los once tipos de paso de la reproducción) y un **Paso 4 · Imprimir el pliego** que ensambla en pantalla el resumen de cada etapa, captura un render limpio del canvas y abre el diálogo de impresión sobre un documento con identidad propia (`@media print`). La narración, las tarjetas, la tabla c–h y el veredicto no cambian de contenido: siguen siendo la fuente de verdad que exige el enunciado; la escena es una segunda vista de **exactamente el mismo estado** (`estadoEnPaso`).

- **Dirección elegida:** *REGISTRO, el taller de prensas* (ganadora para los dos jueces), raised con disciplinas de las otras dos candidatas y podada de tics de IA.
- **Theme statement:** `exacto, entintado, taller de prensas`.
- **Alcance para el 26/11 (Fase A):** mundo completo con transiciones por corte + fundido, cámara por capítulo, Paso 4 con captura e impresión (páginas 1–3). Resortes, lupa, sobreimpresión con muaré y comparación 2×2 en 3D quedan para las fases B y C.
- **Decisiones que necesito de ti:** §9.

## 1. Lectura de diseño

- **Qué es:** página educativa de demo proyectada + autoestudio; Flask + HTML/CSS/JS sin frameworks; Python no cambia.
- **Quién:** el evaluador de Sistemas Operativos (vocabulario: mutex, semáforo, variable de condición, sección crítica, FIFO) y personas sin formación técnica, en español.
- **Modo de la superficie:** *Experience* para la escena y el Paso 4 (la obra lleva la página); *Read* para narración y tabla técnica (no se tocan).
- **Diales:** Creatividad = alta · Densidad = equilibrada en dos registros (aireada en portada y pasos, compacta en resultados y tabla) · Varianza = media-alta en materia y escala, uniforme en profundidad (una luz, una sombra, en DOM y 3D) · Movimiento = cinético en la escena, contenido en la interfaz (UI ≤ 300 ms) y degradable ("menos y más suave" con `prefers-reduced-motion`, nunca cero).
- **Restricciones que mandan sobre el gusto:** demo en vivo y sin internet (Three.js y fuentes vendorizados), proyector (lava los negros: tema claro por defecto, modo oscuro sin negro ni neón), GPU del portátil de la demo (presupuesto medido, render bajo demanda), `prefers-reduced-motion`, y la **verdad de la bitácora**: ningún objeto 3D afirma algo que `/api/simular` no diga (tiempos en ms, orden de la fila, quién chocó con quién).

## 2. Brainstorming: tres conceptos y veredicto

Tres agentes propusieron mundos de familias distintas (el literal del encargo y dos de fuera de la categoría); un arquitecto diseñó la integración técnica; dos jueces (dirección de arte editorial / docente + lego + accesibilidad) puntuaron de 1 a 5.

| | **REGISTRO** · taller de prensas | **ANDÉN** · vestíbulo de despacho | **PAUTA** · partitura en el espacio |
|---|---|---|---|
| Mundo | Nave de imprenta offset: prensas, carros de pliegos con lata de tinta, pupitre con odómetro/tablero de fichas, barrera a franjas con baliza, carril 5S, mesa de luz | Terminal con tablero de solapas, torniquete, casillas numeradas y banco, campana, vías IMP-n, figuras sin rostro | Pliego pautado que avanza bajo una prensa: cada hilo es una cinta, cada impresora un rodillo, 1 ms = 1 cm |
| La carrera se ve como | Dos tintas sobreimpresas **fuera de registro** en la misma hoja (color calculado por multiplicación) | Dos figuras en la zona pintada; el tablero "miente" al final (LIBRES 02 con una vía) | Dos cintas que atraviesan el mismo rodillo: nudo + muaré |
| Firma | Cuentahilos (lupa con semitono) | Arrastrar el tablero = recorrer pasos | Arrastrar el pliego = recorrer el tiempo |
| Paleta / tipo | Amarillo de seguridad + grafito + hormigón + papel; Barlow Condensed + Atkinson + mono | Azul vía + ámbar + cemento; Archivo + Martian Mono + Atkinson | Papel azulado + teal + rosa Riso; Besley + Charter |
| Impreso | *Orden de trabajo* con marcas de corte y captura de la mesa de luz | *Acta* con boletos, panel de salidas y sello | *Lámina* A4 apaisada: la plancha se imprime a sí misma |
| Juez arte editorial (orig./claridad/encaje/viab./impr./a11y) | 4 / 4 / 5 / 2 / 5 / 4 | 3 / 5 / 4 / 3 / 4 / 4 | 5 / 3 / 3 / 4 / 5 / 4 |
| Juez docente + lego | 5 / 4 / 4 / 3 / 5 / 4 | 4 / 5 / 4 / 3 / 4 / 4 | 5 / 3 / 3 / 4 / 4 / 5 |

**Por qué gana REGISTRO:** es el mundo nativo del tema (una práctica sobre impresoras ocurre en una imprenta), no uno prestado; la equivalencia *condición de carrera = dos tintas fuera de registro* es exacta y se calcula desde el solape real de ventanas de la bitácora; tiene **un objeto por concepto del enunciado** (odómetro = `int`, tablero de ganchos = `dict`, rectángulo pintado = sección crítica, barrera + baliza = mutex, carril numerado = fila FIFO, campana = `notify_all`, mesa de luz = veredicto); la baliza es literalmente el *semáforo* del evaluador; mantiene **una sola gramática de profundidad** (papel sobre hormigón, una luz) en DOM y 3D; y su documento impreso es el mejor especificado. Sus defectos se corrigen con donaciones sin cambiar el mundo. ANDÉN es el más claro para un lego (5/5) pero su vestido es el esperado (azul SaaS sobre gris, figuras cápsula, tablero Solari clonado); PAUTA es el más honesto y el más barato, pero su notación exige leyenda y duplica la línea de tiempo que ya existe.

**Donaciones que se adoptan (disciplina, nunca ropa):**

- De ANDÉN: la **sección crítica siempre pintada** (continua con candado, discontinua sin él: "nadie la respeta"; sin candado no desaparece, porque revisar→pausa→actualizar existe igual); la **convención declarada del contador** (con `int` el programa no sabe qué impresora usa cada quien: la prensa se asigna solo para dibujar, la primera libre, y si hay más carros imprimiendo que prensas, comparten); **notify_all despierta a todos** (parpadean todas las lamparitas de la fila, solo el primero suelta las ruedas); el **pupitre que miente al final** (el odómetro muestra el `estado_final` real aunque sea incorrecto); la **prueba del FIFO** en la mesa de luz (pilas ordenadas por `t_obtiene` con su número de llegada); canvas `aria-hidden` (la narración ya es `aria-live`); paridad de teclado del scrub; "**a 2× y 4× la escena resume**" (cortes + fundido, un solo giro de odómetro, nunca trayectos comprimidos que mientan); el impreso **WYSIWYG** (lo que se ve ensamblarse es lo que sale del PDF).
- De PAUTA: **un solo eje de tiempo** compartido por tira de control, línea de tiempo del DOM e impreso (1 ms = una distancia fija, nada se estira; en ráfagas de pasos a < 2 ms la cámara se acerca, la escala no cambia); **escena = función pura de `(estadoEnPaso, t)`**, sin verdad propia; **prensa fantasma** de contorno discontinuo cuando el contador final cree que hay más impresoras que las reales; **degradación medida** (frame medio > 24 ms durante 2 s → sin sombras → sin ornamento → plano SVG); el **capítulo técnico suelta el canvas** (deja de ser sticky y pasa a banda) para que la tabla c–h recupere el ancho; **capturas de detalle** (instante del primer choque, la fila) además de la héroe; **Paso 4 · Imprimir el pliego** como paso nombrado con la lista de etapas visible; leyenda de cuatro pictogramas; `img.decode()` antes de `window.print()`.

**Poda de tics de IA (ambos jueces):** fuera la franja de marcador amarillo bajo el H1, los numerales de paso fantasma al 12 %, la cruz de registro como logotipo repetido (solo marcas de corte en la captura héroe impresa), el efecto máquina de escribir, el polvo en el haz y la respiración de cámara (ni en Fase A ni como atmósfera), la lupa que sustituye al cursor (nunca ocultar el cursor), la luz/linterna que persigue al ratón, el sello de goma, el destello de obturador, el numeral `t` enorme en la esquina (el tiempo vive en la tira de control, mono 14 px). La semilla ("tirada n.º") solo aparece en el colofón del impreso.

## 3. Dirección estética: REGISTRO, el taller de prensas

**Theme statement:** `exacto, entintado, taller de prensas`. Pruebas de rechazo: un resplandor o bloom viola *exacto*; crema + serif viola *taller* (es papelería nostálgica); tarjetas redondeadas simétricas violan *taller* (un taller se ordena por función, no por simetría); cualquier color que no sea tinta de hilo, papel, grafito, máquina o amarillo de seguridad viola *entintado*; cualquier objeto que no codifique un dato de la bitácora sobra.

### 3.1 Mundo: un objeto por concepto

| Concepto del enunciado | Objeto en la nave | Cómo se ve el error |
|---|---|---|
| Persona / hilo | **Carro de pliegos**: carro gris con ruedas, lata de tinta del color del hilo (`--c0…--c6`, Pedro gris `--c7`), pila de 1–3 hojas en blanco (sus páginas reales) y placa con nombre e `Hilo-N` | — |
| Impresora | **Prensa**: cuerpo esmaltado gris-verde, tres cilindros, rodillos que se tiñen con la tinta de quien imprime, bandeja de salida. Con `dict` lleva placa `IMP-n`; con `int` no lleva placa (el contador no sabe cuál es cuál) | Rodillos teñidos de dos tintas a la vez |
| Información compartida (`int`) | **Odómetro** mecánico de ruedas de dígitos en el pupitre: marca las libres | La rueda gira una sola vez aunque dos carros "tiren": resta/suma perdida; al final marca más libres que prensas → **prensa fantasma** de contorno discontinuo |
| Información compartida (`dict`) | **Tablero de ganchos**: un gancho por prensa; cada carro cuelga su ficha de color; la ficha gris de Pedro ya cuelga en IMP-1 | Una ficha tapa a otra en el mismo gancho (sobrescritura); alguien descuelga una ficha ajena (liberación inconsistente) → banderilla roja |
| Sección crítica | **Rectángulo pintado** en el suelo delante del pupitre: entrar a revisar/actualizar es ocupar el rectángulo. Continuo con candado; discontinuo sin él | Dos carros dentro a la vez (ventanas solapadas = `choques`) |
| Mutex / "semáforo" | **Barrera** a franjas amarillo/negro en la boca del rectángulo + **baliza** de tres luces (verde libre, ámbar ocupado con el nombre de quien lo tiene) | Sin candado: barrera retraída y baliza apagada |
| Fila FIFO (variable de condición) | **Carril de cinta amarilla** con puestos numerados; "dormir" = ruedas bloqueadas y lamparita apagada; el número de turno es el puesto | — |
| `notify_all` | **Campana** del pupitre: todas las lamparitas de la fila parpadean, solo el primer turno suelta las ruedas | — |
| Espera activa (sin candado) | El carro **se asoma al pupitre** cada `reintento_ms` desde la línea "ESPERE AQUÍ"; no hay carril | — |
| Páginas | **Hojas** que pasan del carro a los cilindros y caen impresas en la bandeja con la tinta de su dueño; `página k de n` usa la misma fórmula de progreso que la tarjeta del DOM | Dos carros en la misma prensa: hojas **sobreimpresas fuera de registro** (Fase B: multiplicación de tintas; Fase A: hojas de dos colores intercaladas) |
| Devolver | El carro recoge su fajo, vuelve al pupitre (frenado en la barrera si el candado está ocupado: el hueco "esperando el candado para devolver" que ya dibuja la línea de tiempo), gira el odómetro / descuelga su ficha y suena la campana | — |
| Veredicto | **Mesa de luz** D50 en primer plano: las pilas de hojas se tienden en una fila por prensa sobre una regla de acero grabada en ms (`x = t_obtiene`, ancho = duración de impresión) con el número de orden de llegada; con candado quedan en orden y de un solo color; dos pilas solapadas en la misma fila **son** la carrera; la pila fuera de orden o mezclada lleva banderilla roja | — |
| Estado final | Odómetro/tablero con el valor final real junto a la nave real (prensa fantasma si "cree" que hay más) | — |

Pedro: en `dict`, IMP-1 ya está rodando con dos hojas por salir; termina, descuelga su ficha y la prensa queda libre; la fila puede tomarla.

### 3.2 Paleta (estrategia comprometida)

Un único acento de interfaz: **amarillo de seguridad** (solo como relleno con texto grafito; nunca como texto sobre claro). Tintas de hilo **solo como color de dato** (chips, latas, hojas, rodillos), idénticas en DOM y 3D (`renderer.toneMapping = NoToneMapping` + salida sRGB para que el hex coincida). Verde/rojo/ocre siguen el código de planta (producto terminado / rechazado / aviso). Nada de azul SaaS, crema ni violeta.

| Token | Claro ("turno de día") | Oscuro ("turno de noche") | Uso |
|---|---|---|---|
| `--mesa` | `#e9eae6` (hormigón claro) | `#15171a` (nunca #000) | fondo de página y suelo |
| `--papel` | `#fbfbf9` | `#23262a` | superficies, hojas, fichas de opción |
| `--grafito` | `#1a1c1e` | `#ecebe7` | texto |
| `--tenue` | `#585d63` (6.4:1 sobre papel) | `#a7acb3` | texto secundario |
| `--maquina` / `--maquina-oscura` | `#5d6b66` / `#3f4a47` | `#4b5753` / `#2f3836` | esmalte de prensas, rótulos de máquina |
| `--amarillo` | `#f5c400` (12.8:1 con grafito) | `#f5c400` | pestaña-pinza de la opción elegida, cinta del carril, barrera, foco |
| `--ocre-texto` | `#7a5c00` (6:1) | `#f0c75e` | enlaces, avisos como texto |
| `--ok` / `--ok-fondo` | `#157a45` / `#e4f2e8` | `#5cc98f` / `#183526` | visto bueno |
| `--mal` / `--mal-fondo` | `#c0262e` / `#fbe7e6` | `#f27a84` / `#3d1a1f` | banderilla, carrera |
| `--cambio` | `#ffe58a` | `#6b5a12` | lo que acaba de cambiar |
| Tintas de hilo `--c0…--c6`, `--c7` | cian `#0a6fa6`, naranja `#b84f10`, verde `#1e7f4c`, magenta `#b0186a`, petróleo `#0f6f74`, siena `#8a5a2b`, índigo `#3d4fb5`; Pedro gris `#6b6f74` (todas ≥ 4.5:1 con texto blanco) | iguales (son dato) | chips, avatares, latas, hojas, rodillos |

Modo oscuro = la nave de noche con lámparas cálidas sobre las prensas y el papel como lo más claro; nunca "casi negro + neón". El contraste de todos los pares se verifica en la auditoría (§7) y en el proyector.

### 3.3 Tipografía (tres voces, servidas en local)

1. **Rótulo de taller:** *Barlow Condensed* 700 (OFL, linaje DIN: la letra de placas de máquina y señalética de nave). Usos: H1 (56 px, caja de frase, sin franja de marcador), preguntas de paso (28 px), numerales de paso **sólidos de 40 px dentro de la pestaña amarilla** (no fantasmas), rótulos en mayúsculas 13 px (+0.08 em), dígitos del odómetro y del contador DOM (cifras tabulares). Respaldo de sistema en el mismo linaje: *DIN Condensed Bold* (macOS), *Bahnschrift SemiCondensed* (Windows), *Arial Narrow*.
2. **Lectura:** *Atkinson Hyperlegible* 400/700 (OFL; distingue 0/O, 1/l/I, b/d a distancia de proyector). Usos: cuerpo 18 px/1.55 (≤ 62ch), narración 17 px, tarjetas 16 px, tabla 14 px. Respaldo: *Charter* (macOS, nacida para imprimir), *Cambria* (Windows), `system-ui`.
3. **Ticket de trabajo:** monoespaciada del sistema (`ui-monospace`, Menlo/Consolas): tiempos en ms, tira de control, literales (`asignar("Ana")`, `libres = 1`). Cero bytes, cero riesgo offline.

Vendorización: `src/static/fonts/*.woff2` (subconjunto latin + latin-ext, ≈ 120 KB en total) con `@font-face`, `font-display: swap` y `size-adjust` para que el respaldo no reacomode; `document.fonts.load` antes de generar cualquier `CanvasTexture` con esas fuentes. Si no se descargan, la página se ve con DIN Condensed + Charter + Menlo en este Mac: misma voz, sin truco.

### 3.4 Composición

Primer viewport a 1440×900 (proporcional a 1920×1080 proyectado): partición asimétrica **56 / 44**; la columna de texto se superpone 48 px al canvas y proyecta una sombra de contacto sobre el hormigón; el canvas va **a sangre** por arriba, derecha y abajo y es *sticky* durante configuración, reproducción y veredicto; en el capítulo técnico deja de ser sticky y pasa a una banda sobre la tabla c–h, que recupera los 1100 px.

```
┌──────────────────────────────────────────────┬───────────────────────────────────────┐
│ SISTEMAS OPERATIVOS · SISTEMA DE IMPRESORAS   │                                       │
│                                               │   (nave a sangre: prensa gris-verde   │
│ ¿Qué pasa cuando varias personas              │    al fondo-derecha, dos carros con   │
│ imprimen al mismo tiempo?        ← Barlow 56  │    lata de tinta en la puerta, pupitre│
│                                               │    con odómetro "1" en el tercio      │
│ Descripción en Atkinson 18/1.55, ≤ 62ch …     │    derecho, rectángulo pintado,       │
│ ¿Qué significan las palabras técnicas?        │    barrera retraída, baliza apagada,  │
│                                               │    luz de lucernario, sombra de       │
│ ┌─1─┐ ¿Cómo guarda el programa…?              │    contacto; hormigón = fondo)        │
│ │ ▌ │ ┌────────────────┐ ┌────────────────┐   │                                       │
│ └───┘ │ pinza amarilla │ │                │   │   etiquetas DOM proyectadas (máx. 4): │
│       │ Un contador    │ │ Lista con…     │   │   "Ana · 1 página", "IMP-1 · libre"   │
│       │ libres = 1     │ │ IMP-1: Pedro   │   │                                       │
│       └────────────────┘ └────────────────┘   │   tira de control · t = 0.0 ms        │
├───────────────────────────────────────────────┴───────────────────────────────────────┤
│ (bajo el pliegue: paso 2, paso 3, escenarios, Simular; al bajar, la cámara baja)       │
└───────────────────────────────────────────────────────────────────────────────────────┘
```

Reproductor: la rejilla actual (Información compartida · Personas · narración · veredicto · detalle técnico) se mantiene en la columna de texto; el canvas sticky muestra la nave en el instante del paso; bajo el canvas, la **tira de control** de 6 px (segmentos con la tinta de cada persona en su intervalo real de impresión, lector mono `t = 12.4 ms`, siempre visible) sustituye a la barra de progreso. Móvil (< 900 px): canvas como franja superior sticky de 38 vh; < 600 px: una imagen estática por paso.

Fichas de opción: hojas blancas de corte recto (radio 0–2 px), borde de corte inferior y sombra de contacto; la elegida lleva la **pestaña-pinza amarilla** de 4 px en el borde superior (donde la prensa agarra el pliego) y su numeral de paso dentro. Botones: pulsado `scale(.98)` 80 ms, suelta 160 ms ease-out. Narración: cada renglón entra 180 ms (`translateY(6px)` + opacidad). Sin emojis como iconos: glifos SVG de trazo 1.5 px (carro, prensa, barrera, carril, hoja), también en el impreso.

### 3.5 Aleatoriedad controlada

Semilla por sesión (`crypto.getRandomValues`, guardada en `sessionStorage`; `?tirada=K7` la fija para capturas y para la demo). **Varía:** ruido y rozaduras del hormigón, salpicaduras junto a cada prensa, fase y amplitud de curvatura de cada hoja, maqueta del "documento" procedural de cada hoja, jitter de aparcamiento dentro de un puesto (±4 cm, nunca el orden), desgaste de la pintura amarilla, variante de esmalte de las prensas (tres gris-verde/azul), ángulo del lucernario ±6°. **Nunca varía:** todo lo que viene de `/api/simular` (tiempos, orden y puestos de la fila, páginas, quién está en qué prensa en `dict`, valores del odómetro/tablero, choques, en_conflicto), la tinta de cada hilo, la disposición de prensas y carros (determinista a partir de N y P), los puntos de vista de cámara y la cámara de captura. El azar solo toca textura, fase y ornamento; jamás geometría o color que signifique algo.

### 3.6 Movimiento y `prefers-reduced-motion`

- Escena: transiciones de pose con `dur = clamp(0.6 · velocidadPaso(), 120, 900)` ms, así siempre terminan antes del siguiente paso a cualquier velocidad; con `duracionPasoMs < 220` entra el modo "resumen" (sin transitorios, sin stagger). Paso manual: 420 ms con transitorios (el público mira). Retroceso o salto: 120 ms sin transitorios: la verdad es el estado, no el trayecto.
- Interfaz: ease-out fuerte (`cubic-bezier(.16,1,.3,1)`) para entradas, ≤ 300 ms, interrumpible (transiciones, no keyframes), solo `transform`/`opacity`.
- Reduced motion = **menos y más suave**, no cero: cortes con fundido de 180–250 ms, hojas que aparecen en destino, sin parallax, sin ornamento animado; se conservan cambios de color, opacidad y encendidos (son información). La regla global actual de `style.css` (`animation: none !important`) se reescribe en ese sentido; la escena consulta la media query por JS (la regla CSS no alcanza a WAAPI ni a Three) y escucha sus cambios.

## 4. Arquitectura de estados e integración

Principio: **aditiva y desacoplada**. `app.js` sigue siendo un script clásico y la única fuente de verdad; la escena (`escena3d/`) y la impresión (`impresion.js`) son módulos ES que escuchan `CustomEvent` en `document` y exponen una API mínima en `window.escena3d`. Si los módulos no cargan (sin WebGL, sin módulos ES, archivo bloqueado, `?3d=0`), la página funciona exactamente como hoy.

### 4.1 Puntos de enganche en `app.js` (≈ 45 líneas)

- `emitirConfiguracion(origen)` → `escena:configurar` desde el `change` del formulario, los botones +/−, `aplicarPreajuste`, los botones del veredicto y la comparación (los `checked = true` por código no disparan `change`).
- `pedirSimulacion`: `escena:cargando` antes del `fetch`; `escena:error` en el `catch`.
- `cargarEnReproductor`: tras `innerHTML = htmlReproductorBase(r)` → `escena:cargar {r, cfg, pasos, estadoEn: (i) => estadoEnPaso(r, pasos, i), hueco}`.
- `dibujar()`: tras calcular `est` → `escena:paso {i, total, paso, est, r, cfg, pasos, duracionPasoMs: velocidadPaso(), reproduciendo, factorVelocidad}` (idempotente: puede repetirse para el mismo `i`).
- `comparar()`: `escena:comparar {datos, hueco}`.
- `htmlReproductorBase`: `<div class="escena3d-hueco" aria-hidden="true">` + tira de control + botón **Paso 4 · Imprimir el pliego**; `conectarControles`: `app:imprimir` (cancelable; si nadie lo cancela, `window.print()` con las reglas mínimas).
- `htmlPersona`: `data-persona`; `textoEstadoPersona(p)` extraída (tooltips e impreso).
- Final: `window.appImpresoras = Object.freeze({estadoEnPaso, construirPasos, htmlRecurso, htmlFila, htmlPersona, htmlVeredicto, htmlDetalleTecnico, textoEstadoPersona, tituloVeredicto, explicacion, …})` para que el documento impreso reutilice el mismo HTML.
- Apretón de manos: el módulo emite `escena:lista` al iniciar; `app.js` responde con la configuración actual (y el resultado cargado, si lo hay).

**Canvas viajero:** el módulo crea una sola vez `<div id="escena3d">` con su `<canvas>`; en configuración vive en `#escena3d-anclaje` (columna derecha) y en `escena:cargar` se mueve al hueco del reproductor (mover un canvas dentro del documento conserva el contexto WebGL); `ResizeObserver` ajusta el tamaño tras cada reinserción.

### 4.2 Contrato de estado

```
escena:configurar { tipo, mutex, usuarios, impresoras_libres,
                    avanzados: {pausa_ms, tiempo_pagina_ms, llegada_ms, reintento_ms, repeticiones}, origen }
escena:cargar     { r, cfg, pasos, estadoEn, hueco }          // r = resultado literal de /api/simular
escena:paso       { i, total, paso: pasos[i], est: estadoEnPaso(r, pasos, i), r, cfg, pasos,
                    duracionPasoMs, reproduciendo, factorVelocidad }
escena:comparar   { datos, hueco }
app:imprimir      { r, cfg, pasos, estadoEn, datosComparacion }   // cancelable
```

Al recibir `escena:cargar` la escena precalcula: `impresoras` (claves de `estado_inicial` en `dict`; `cfg.impresoras_libres` ranuras anónimas en `int`), `slotDe[nombre]` (en `dict` la verdad `persona.impresora`; en `int` la **convención declarada**: recorriendo las personas por `t_obtiene`, cada una ocupa la ranura libre de menor índice; si no hay ranura libre, comparte la de su pareja de choque), las `etapas` para el impreso (pedir = inicio/candado/revisa/toma/mira · esperar = fila/rindio · imprimir = imprime · devolver = termina/devuelve · final) y la geometría estática de hojas y salpicaduras.

**Pose objetivo** = función pura `calcularPose(r, cfg, pasos, i, est)` → `{camara, luz, pupitre, barrera, baliza, prensas[], carros{}, fila, mesaDeLuz, transitorios[]}`. Toda transición interpola hacia la pose; no hay animaciones acumulativas, así que retroceder, saltar o recargar siempre converge.

### 4.3 Máquina de estados

`inactiva` (sin WebGL, contexto perdido, `?3d=0`) · `configurando` (sub-foco `tipo | mutex | cantidad` por `origen` o por el `IntersectionObserver` de los pasos) · `cargando` (prensas calentando, odómetro girando en vacío; sin barra falsa) · `reproduciendo` (sub-estado = `paso.tipo`) · `final` (pose héroe: mesa de luz) · `comparando` (estado final del resultado seleccionado; 2×2 en 3D solo en Fase C) · `capturando` (un tick).

Reacción por paso de configuración: **Paso 1** · *Contador* → el frontal del pupitre gira 90° al odómetro con "P" y las prensas pierden la placa · *Lista* → gira al tablero de ganchos, la ficha gris de Pedro cuelga en IMP-1 y su prensa arranca. **Paso 2** · *Con candado* → la cinta amarilla se revela a lo largo del carril, se pintan los puestos, la barrera sube y la baliza se enciende en verde; el rectángulo pasa a continuo · *Sin candado* → carril, barrera y baliza se retiran; el rectángulo queda discontinuo. **Paso 3** · +1 persona → entra un carro por la puerta con su lata y su pila (1 + i mod 3 hojas); −1 sale · +1 impresora → una prensa nueva por la diagonal y el suelo se alarga; la cámara reencuadra la envolvente. Opciones avanzadas: tiempo por página = velocidad de rodillos; llegadas = separación de los carros en la puerta; pausa = cuánto dura el carro dentro del rectángulo.

Reacción por tipo de paso de la reproducción (`construirPasos`):

| `paso.tipo` | Pose / transitorio |
|---|---|
| `inicio` | carros en la puerta por orden de llegada; Pedro a mitad de tirada en IMP-1; odómetro/tablero = `estado_inicial` |
| `candado` | el carro se detiene en la barrera; baliza ámbar con el nombre de quien la tiene |
| `fila` | el carro va a su puesto (por número de turno), bloquea ruedas y apaga la lamparita (`wait()`) |
| `mira` | sin carril: el carro se asoma al pupitre; a muchas veces, la cadencia se resume (declarada como convención: el servidor entrega conteo e intervalo) |
| `revisa` | entra al rectángulo (con candado: barrera sube, baliza ámbar); si `paso.carrera`, dos carros dentro a la vez y el rectángulo se raya |
| `toma` | odómetro gira / ficha cuelga; el carro va a su prensa (o a la de su pareja de choque, compartida); rodillos se tiñen |
| `imprime` | hojas pasan una a una según `progreso`; `página k de n` idéntico a la tarjeta |
| `termina` | recoge el fajo y vuelve al pupitre, frenado en la barrera si está ocupada |
| `devuelve` | odómetro sube / ficha descolgada (ajena → banderilla); campana: parpadean todas las lamparitas, solo el primer turno suelta las ruedas; el carro deja su fajo en la mesa de luz |
| `rindio` | el carro sale por la puerta con las hojas sin imprimir, en gris |
| `final` | cámara a la mesa de luz; pilas en orden real con números de llegada; banderillas en lo mezclado o fuera de orden; prensa fantasma si el odómetro cree de más |

### 4.4 Grafo de escena y presupuesto

Primitivas y geometría procedural, sin modelos externos: suelo (plano con shader de ruido y pintura por SDF; Fase A: plano con juntas), prensas (`BoxGeometry` + `CylinderGeometry` fusionadas, una `InstancedMesh` de cuerpos y otra de rodillos), carros (`InstancedMesh` de cuerpos, ruedas, latas y placas con un atlas `CanvasTexture` de nombres), hojas (`InstancedMesh` de planos con atributos por instancia: tinta, progreso, fase de curvatura; Fase B: desplazamiento de registro y multiplicación), pupitre (odómetro con ruedas de dígitos `CanvasTexture` / tablero de ganchos con fichas), barrera (pluma a franjas, rota 0→80°), baliza (tres cilindros, uno emisivo a la vez, sin bloom), campana, mesa de luz (plano emisivo D50 con regla de ms), etiquetas en **capa DOM propia** proyectada con `vector.project` (no dentro del WebGL: nítidas e independientes del `innerHTML` que `dibujar()` reconstruye). Cámara perspectiva 32° en un rig (pose por capítulo + parallax). Luz: hemisférica + direccional neutra D50 (las cabinas de inspección son D50); sombras de contacto en planos; mapa de sombras 1024 solo si la sonda de 2 s lo permite.

Presupuesto: ≤ 40 draw calls, < 60 k triángulos con N = 20 y P = 10, ≤ 3 luces, 0 postproceso, `pixelRatio ≤ 1.5`, `antialias` solo bajo 2.2 Mpx, render bajo demanda (el rAF solo vive mientras hay tweens, resorte, hover o cambio), pausa fuera de pantalla y con la pestaña oculta, animación ociosa a 30 fps. Degradación medida: frame medio > 24 ms durante 2 s → sin sombras → sin ornamento → plano SVG con aviso. `?depurar=1` muestra fps, draw calls y triángulos.

### 4.5 Micro-interacciones

- **Cursor:** la dirección de la luz principal y un parallax de cámara (±2.5° yaw, ±1.5° pitch) siguen al puntero con resorte críticamente amortiguado; el cursor del sistema nunca se oculta; se ignora en táctil; se apaga con reduced-motion. Hover sobre un carro o una prensa (raycast coalescido a un rAF): resalte (escala 1.06 + emisivo 120 ms), etiqueta DOM con nombre · `Hilo-N` · estado · `t_obtiene → t_fin_impresion`, y resalte cruzado de la tarjeta `.persona[data-persona]` (re-consultada tras cada `dibujar`). Hover sobre una tarjeta del DOM resalta el carro. Clic en un carro: desplaza la narración a su última entrada.
- **Scroll / progreso:** `IntersectionObserver` sobre los pasos y secciones fija el capítulo de cámara (pupitre → barrera → planta alta → nave en reproducción → mesa de luz → banda técnica) con amortiguación (τ ≈ 220 ms); el scroll nunca se secuestra ni controla el tiempo de la simulación; dentro de cada capítulo, ±0.35 m de altura de cámara como parallax. La **tira de control** es el scrub (Fase B): arrastrar sobre ella mueve `reproductor.i` + `detener()` + `dibujar()` (nunca al revés), con paridad de teclado ← → Inicio Fin y foco explícito; los botones del DOM siguen siendo el control primario.
- **Formulario y reproductor:** pestaña-pinza y numeral sólido en la opción elegida (180 ms); los contadores ± ruedan el dígito en vertical como odómetro (180 ms) mientras el carro/prensa entra en 3D; renglones de narración 180 ms; estados de tarjeta por cambio de color (120 ms).

### 4.6 Accesibilidad y fallbacks

Canvas `aria-hidden="true"` (la narración, las tarjetas y la tabla ya son el equivalente accesible y `#resultado` es `aria-live`); un resumen oculto de una frase por paso; ninguna información solo por color (tintas de hilo + nombre + inicial; estados con rótulo y pictograma); amarillo solo como relleno con grafito; contrastes ≥ 4.5:1 en ambos temas; un único `tabindex` itinerante si hay etiquetas por teclado (no 30 paradas de Tab); `touch-action: pan-y` sobre la tira de control; `Esc` salta la coreografía y cierra el diálogo. Sin WebGL o con contexto perdido: plano SVG cenital con el mismo mapeo y colores, actualizado por paso, que también es la figura del impreso. Sin módulos ES: no se ejecuta nada nuevo y el botón Imprimir imprime la página con las reglas mínimas. `?3d=0`: la página actual, intacta, para la demo si algo falla.

## 5. Paso 4 · Imprimir el pliego

### 5.1 Coreografía (≈ 3 s; `Esc` o "Saltar"; reduced-motion ≈ 600 ms solo con fundidos)

1. **Silencio (0–300 ms):** se pausa el reproductor; controles, selector de velocidad y botones se desvanecen; la lista de etapas (Recurso · Candado · Personas · Reproducción · Veredicto · Pliego) permanece visible.
2. **Mesa de montaje (300–1000 ms):** la cámara vuela a la vista cenital de la mesa de luz con iluminación de impresión (sin parallax, sin ornamento); sobre el hormigón aparece una hoja A4 descentrada un 6 % a la derecha y sus cuatro marcas de corte se dibujan escalonadas 60 ms.
3. **Captura (≈ 1000–1300 ms):** `renderer.render` + `toDataURL` en la **misma tarea** (sin `preserveDrawingBuffer`), a 2× con tope 2048×1280, cámara canónica no sembrada; dos vistas en Fase A (mesa de luz héroe, nave en estado final) y dos más en Fase B (instante del primer choque, la fila con puestos); las `<img>` se decodifican (`img.decode()`) antes de seguir; la héroe se revela en la hoja de arriba abajo en 420 ms (una hoja saliendo de la bandeja).
4. **Imposición (1300–2600 ms):** cinco piezas vuelan desde su posición real en la página (FLIP, 220 ms ease-out cada una, 140 ms de escalón) a su casilla de la hoja: ficha del paso 1, del paso 2, del paso 3 (N, P y parámetros), la tira de tiempo de los hilos y el veredicto con su lista de verificación; cada una "sella" al posarse (opacidad .85→1, 120 ms).
5. **Listo (≈ 2.8 s):** línea "Pliego listo · 3 páginas" y `window.print()` (dentro de la ventana de activación del usuario), más los botones "Imprimir ahora" (por si el navegador no abre el diálogo) y "Volver al taller". `beforeprint` (Ctrl/Cmd+P sin pasar por el botón) construye o reutiliza el documento de forma síncrona y declara honestamente "captura en el paso i de n"; `afterprint` restaura la escena y el foco.

La "mesa de montaje" **es** `#pliego-impresion`, un diálogo accesible (`role="dialog" aria-modal`, `inert` en el resto, foco al primer control) construido con el mismo HTML que la página (`window.appImpresoras`) y la hoja de estilos de impresión: lo que se ve ensamblarse es lo que sale del PDF.

### 5.2 Documento impreso: "Orden de trabajo"

A4 vertical (sobrevive en Carta), márgenes 14 mm laterales / 16 mm arriba y abajo, tema claro forzado (se re-declaran los tokens claros en `@media print`), `print-color-adjust: exact` solo donde el color es dato (chips, latas, barras, veredicto), jerarquía por tipografía y filetes finos (Chrome imprime sin fondos por defecto), redundancia inicial + trama para blanco y negro, emojis sustituidos por glifos SVG, `thead` repetido por página, filas sin partir, `orphans/widows: 3`, pie fijo por página (`position: fixed`; respaldo de línea corrida). Ocultos: cabecera de navegación, formulario, glosario, controles, botones, selector, canvas vivo y `summary` (los `details` se abren por JS antes de imprimir).

- **Página 1 · Orden de trabajo:** línea de pie en mono 9 pt (fecha y hora, versión, *tirada n.º*); título en Barlow Condensed 36 pt generado con datos reales ("Orden de trabajo · Lista con nombres · con candado y fila · 3 carros · 1 prensa") y el título del veredicto debajo; la **captura héroe** de la mesa de luz a todo el ancho (16:10, con las únicas marcas de corte del documento) y pie: "Estado final: pilas de hojas por prensa en orden de obtención; dos pilas solapadas en la misma fila = dos personas en la misma impresora"; ficha de trabajo en tres columnas (Paso 1 / 2 / 3 con la opción elegida, su nombre técnico en mono y los parámetros avanzados); veredicto con la lista de verificación de cinco criterios (✓/✗ en SVG) y la estadística de repeticiones; leyenda de cuatro pictogramas y la convención del contador cuando aplique.
- **Página 2 · Qué pasó, paso a paso:** la narración completa a dos columnas (`t` en mono alineado a la derecha · chip del hilo · texto; alertas de carrera con filete izquierdo tramado) y la línea de tiempo de los hilos re-renderizada en SVG para papel con su leyenda, en el **mismo eje de ms** que la mesa de luz.
- **Páginas 3+ · Detalle técnico de los hilos (c–h):** la tabla completa (columna *Fila de turnos* con candado), *Estado final del recurso compartido* (inicial → final), la matriz 2×2 si se comparó, el JSON de configuración en mono (reproducibilidad) y el colofón ("Hecho en Python: `threading.Thread`, `threading.Condition`, Flask; Three.js vendorizado · tirada n.º …").

### 5.3 Wireframe de la página 1

```
┌──────────────────────────────────────────────────────────────┐
│ 26 NOV 2026 · 10:42 · LISTA CON NOMBRES · TIRADA N.º K7      │ ← mono 9 pt
│                                                              │
│ ORDEN DE TRABAJO                               Barlow 36 pt  │
│ Lista con nombres · con candado y fila · 3 carros · 1 prensa │
│ ✓ Todas imprimieron, por turnos y en orden                   │
│ ┼                                                          ┼ │ ← marcas de corte
│ │        [captura: mesa de luz cenital, pilas por prensa]  │ │
│ │         regla de ms · números de llegada 1 2 3           │ │
│ ┼                                                          ┼ │
│ Estado final: pilas de hojas por prensa en orden de obtención│
│ ┌─ 1 Recurso ──┐ ┌─ 2 Candado ─────┐ ┌─ 3 Personas ─────────┐│
│ │ Lista (dict) │ │ Con candado y   │ │ 3 + Pedro · 1 prensa ││
│ │ IMP-1: Pedro │ │ fila (Condition)│ │ pausa 10 · pág 20 …  ││
│ └──────────────┘ └─────────────────┘ └──────────────────────┘│
│ VEREDICTO  ✓ Las 3 personas imprimieron (Ana → Luis → María) │
│            ✓ Nunca hubo más de 1 persona en la misma impresora│
│            ✓ Se respetó el orden de llegada  ✓ Todas libres  │
│            ✓ Nadie cambió la información a la vez · 10/10 ok │
│ Cómo leer: ▭ carro = persona · ▤ pupitre = información …     │
│ Sistema de Impresoras en Red · SO · pág. 1/3                 │ ← pie fijo
└──────────────────────────────────────────────────────────────┘
```

## 6. Archivos

Nuevos: `src/static/vendor/three/three.module.js` (+ `LICENSE`, `VERSION.txt`), `src/static/fonts/*.woff2`, `src/static/escena3d/{index,pose,mundo,animacion,interaccion,captura,shaders,ruido,tema}.js` (≈ 1 600 líneas en total), `src/static/impresion.js` (≈ 300), `src/static/documento.css` (≈ 300), `src/static/iconos.svg` (glifos: carro, prensa, barrera, carril, hoja, ✓, ✗), `tests/web/run.mjs` (+ helpers), `docs/plan-escena-3d.md` (este).
Modificados: `src/templates/index.html` (+15: `data-paso`, anclaje, `modulepreload`, dos `<script type="module">`, fuentes), `src/static/app.js` (+45/−5), `src/static/style.css` (tokens y voces nuevas, dos columnas, pestaña-pinza, tira de control, reduced-motion "menos y más suave", `@media print` mínimo), `README.md` (sección "Escena 3D e impresión", vendorización, pruebas web, nota "Three.js es una biblioteca vendorizada, no un framework"), `src/app.py` (opcional, +1: `mimetypes.add_type('text/javascript', '.js')` si la demo va en Windows).

Vendorización de Three.js: **r169 (`three@0.169.0`, MIT)**, la última cuyo `build/three.module.js` es un único archivo ESM autocontenido (≈ 1.2 MB; desde r170 se parte en `three.module.js` + `three.core.js`). Se obtiene una vez con red (`npm pack three@0.169.0` → copiar `build/three.module.js` y `LICENSE`; verificar `sha512` y que `grep -c three.core.js` dé 0) y se carga con `<link rel="modulepreload">` + `import * as THREE from '../vendor/three/three.module.js'` (ruta relativa, sin import map, extensión `.js`).

## 7. Plan de construcción y verificación

| Fase | Contenido | Criterio de aceptación |
|---|---|---|
| **A0 Cimientos** (26/11) | vendorizar Three y fuentes; plantilla; hooks en `app.js`; `index.js` con detección WebGL, canvas viajero, estados `inactiva/configurando`, `?3d=0`; tokens y dos columnas en CSS; reduced-motion reescrito; `@media print` mínimo | con y sin los módulos la página se comporta como hoy (T1, T9); 20 tests Python en verde |
| **A1 Mundo** (26/11) | suelo, prensas, carros, pupitre (odómetro/tablero), rectángulo, carril, barrera, baliza, campana, mesa de luz; layouts para N ≤ 20 y P ≤ 10; cámara por capítulo (corte + fundido); reacción a `escena:configurar` | T2 (configuración reactiva) y T12 (presupuesto) |
| **A2 Reproducción** (26/11) | `pose.js` (convención del contador, etapas), `animacion.js`, los once tipos de paso por corte + fundido, hojas por fundido, transitorios básicos (choque rayado, campana), `final` con mesa de luz y prensa fantasma, tira de control | **T3**: en cada paso, estado del carro = clase `estado-*` de su tarjeta, odómetro = `.contador-numero`, fila = `.ficha-fila`; convergencia tras saltos y retrocesos |
| **A3 Paso 4** (26/11) | `captura.js` (2×, misma tarea, `alt`, leyenda), `impresion.js` (documento con `appImpresoras`, preparación anticipada al llegar al final, `beforeprint/afterprint`, diálogo accesible), `documento.css` páginas 1–3, emojis → SVG, coreografía corta (silencio → captura → imposición → print) | T4, T5, T6, T10; PDF de prueba guardado como evidencia |
| **B** | resortes y trayectos de carros, scrub sobre la tira de control, hover bidireccional + etiquetas, sobreimpresión por multiplicación con desplazamiento de registro derivado del solape, revelado de pintura, capturas de detalle, FLIP completo | T5 completo, T7, T11 |
| **C** | mesa de luz 2×2 para la comparación, variantes de esmalte, cuentahilos como anillo opcional (sin ocultar el cursor), anticolisión de etiquetas, HUD `?depurar` | T12 en el portátil de la demo |

Pruebas web (`tests/web/run.mjs`, playwright-core + headless shell ya instalados, WebGL por SwiftShader, `?tirada=42`): T1 humo sin errores ni peticiones externas · T2 configuración reactiva · **T3 verdad sincronizada** (la prueba clave) · T4 captura · T5 impresión (diálogo, coreografía terminada, `print` llamado una vez, `emulateMedia('print')`, `page.pdf` con ≥ 3 páginas) · T6 Cmd+P directo · T7 reduced-motion · T8 sin WebGL · T9 sin módulos · T10 tema oscuro e impresión en claro · T11 determinismo por semilla · T12 presupuesto y móvil (375 px sin desplazamiento horizontal). Ensayo manual el día de la demo: `chrome://gpu`, Wi-Fi apagada, `?tirada=7`, "Muy rápido" con N = 20 y P = 10 (fps ≥ 50), zoom 125 % a 1920×1080, "Guardar como PDF" y revisión de saltos de página, amarillo y grises en el proyector. Las capturas de `evidencias/` y el README se rehacen después, cuando lo pidas.

## 8. Riesgos honestos

1. **Calendario:** la Fase A es un día de trabajo concentrado; la demo debe poder ir con `?3d=0` (página actual) si algo falla, y la animación de la demo será por corte + fundido (resortes y trayectos en Fase B).
2. **Offline:** Three.js y las fuentes hay que descargarlos hoy con red; después, cero peticiones externas (T1 lo comprueba).
3. **Proyector:** lava el contraste; probar el amarillo con grafito y los grises ≥ 4.5:1 proyectados; no depender del modo oscuro.
4. **Dos vistas del mismo estado** pueden desincronizarse por un error en `pose.js`: T3 es la red de seguridad; la convención del contador va rotulada en pantalla y en el impreso.
5. **Impresión:** Chrome y Safari difieren en `print-color-adjust`, pie fijo y cajas de margen; se prueba en el navegador de la demo y se guarda un PDF de respaldo.
6. **Legibilidad para un lego:** carro = persona y barrera = candado se aprenden con la leyenda de cuatro pictogramas y las etiquetas proyectadas; el DOM sigue narrando.
7. **Si la demo se proyecta desde otro equipo** (Windows), las fuentes de sistema cambian y `.js` puede servirse como `text/plain`: por eso se vendorizan los woff2 y se añade la línea de `mimetypes` en `app.py`.

## 9. Decisiones abiertas (lo que necesito de ti)

1. **Dirección:** REGISTRO (taller de prensas) con las donaciones y la poda de §2. Alternativas: ANDÉN (más legible para un lego, vestido más previsible) o PAUTA (más honesto y barato, notación que exige leyenda).
2. **Alcance para el 26/11:** Fase A (A0–A3) tal como está, con `?3d=0` de seguridad.
3. **Descargas con red (necesito tu OK explícito):** `three@0.169.0` desde el registro de npm (`three-0.169.0.tgz`, ≈ 27 MB descomprimido, se copian 2 archivos: `three.module.js` ≈ 1.2 MB y `LICENSE`) y las fuentes OFL *Barlow Condensed* y *Atkinson Hyperlegible* como woff2 (≈ 120 KB) desde su repositorio oficial. Si prefieres no descargar fuentes, se usan DIN Condensed + Charter + Menlo del sistema.
4. **En qué equipo y navegador se proyecta** (macOS/Windows, Chrome/Safari): decide el respaldo de fuentes, la línea de `mimetypes` y el navegador en el que se prueba el PDF.
5. **Formato del impreso:** A4 vertical (propuesto) o Carta.
