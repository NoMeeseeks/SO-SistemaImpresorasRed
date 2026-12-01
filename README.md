# SO-SistemaImpresorasRed

Repositorio de la asignatura Sistemas Operativos para el proyecto **Sistema de Impresoras en Red**.

## Integrantes

| Nombre | Apellido |
|--------|---------------|
| Xavier | Santamaria |
| Matthews | Vega |

## Descripción de la situación

Simulación de un entorno donde múltiples usuarios envían documentos a un
conjunto limitado de impresoras conectadas a una red, gestionando el orden
y la disponibilidad de los dispositivos.

## Análisis

Las unidades de ejecución participantes son los procesos o hilos que reciben y gestionan las solicitudes de impresión, junto con los procesos o hilos que administran las impresoras. Los recursos compartidos principales son las impresoras disponibles y la cola de trabajos pendientes. Se requiere cooperación porque varias solicitudes pueden llegar al mismo tiempo; por ello, el sistema debe ordenar los trabajos, controlar la disponibilidad de las impresoras y evitar que dos unidades asignen simultáneamente un mismo recurso. La siguiente tabla compara cómo se implementaría cada modelo en esta situación.

**Tabla 1.** *Comparación de modelos en el Sistema de Impresoras en Red*

| Criterio | Memoria Compartida | Paso de Mensajes |
|---|---|---|
| **Ubicación del recurso** | La cola de trabajos y el estado de cada impresora (libre/ocupada) se guardan en una zona de memoria a la que acceden todos los procesos. | Un proceso servidor de impresión (spooler) es el único que guarda la cola y el estado de las impresoras. |
| **Envío de un documento** | El usuario escribe directamente su trabajo al final de la cola compartida. | El usuario envía un mensaje y el servidor lo agrega a su cola. |
| **Asignación de impresora** | Cada impresora libre revisa la cola compartida y toma el siguiente trabajo. | El servidor elige el siguiente trabajo y envía un mensaje a una impresora libre. La impresora avisa con un mensaje cuando termina. |
| **Control de conflictos** | Se necesitan mutex para proteger la cola y semáforos para contar las impresoras libres y los trabajos pendientes. Un error en la sincronización provoca condiciones de carrera. | Los conflictos se evitan por diseño, porque solo el servidor modifica la cola. Los mensajes se atienden uno por uno. |
| **Orden de atención** | Depende de que todos respeten correctamente el acceso a la cola (FIFO protegida). | El servidor garantiza el orden FIFO o por prioridad de forma centralizada. |
| **Adecuación a una red** | Poco natural, porque los usuarios están en equipos distintos que no comparten físicamente la memoria. | Natural, porque la comunicación en red ya funciona mediante mensajes. |
| **Ventajas** | Acceso muy rápido a los datos y menor costo de comunicación dentro de una misma máquina. | Mayor seguridad y orden, fácil de escalar (agregar usuarios o impresoras) y menos errores de sincronización. |
| **Desventajas** | Mayor complejidad para sincronizar, riesgo de interbloqueos y datos corruptos. Difícil de aplicar entre equipos distintos. | Más lento por el envío de mensajes. El servidor puede convertirse en un cuello de botella o punto único de falla. |

### Conclusión del análisis

Tras la comparación, el modelo más adecuado para este escenario es el de **Paso de Mensajes**. Los usuarios y las impresoras están distribuidos en una red y no comparten físicamente una misma memoria, por lo que comunicarse mediante mensajes refleja de forma directa el funcionamiento real del sistema. Además, centralizar la cola en un servidor de impresión garantiza que cada trabajo se asigne a una sola impresora, que se respete el orden de llegada y que ningún documento se pierda o se mezcle, sin depender de mecanismos de sincronización complejos. Aunque la Memoria Compartida ofrece mayor velocidad, sus ventajas pesan menos en este caso, porque el tiempo de impresión es mucho mayor que el de enviar un mensaje. En cambio, sus riesgos de condiciones de carrera e interbloqueos sí afectarían directamente la fiabilidad del sistema.

## Solución concurrente: el ciclo completo de una impresión

La práctica pide un recurso compartido de tipo básico y otro de tipo complejo, cada uno **sin** y **con** sincronización, así que la implementación usa **memoria compartida** (hilos de un mismo proceso) aunque el análisis anterior recomiende paso de mensajes para un sistema real. La *cola de trabajos pendientes* del diseño aparece aquí como la **fila de turnos** del mecanismo de sincronización.

Cada persona es un hilo `Usuario` (`threading.Thread`) que completa el **ciclo de vida** de un trabajo de impresión:

```
pedir una impresora → esperar si no hay → obtenerla → imprimir (1, 2 o 3 páginas) → devolverla → terminar
```

La simulación termina cuando todas las personas imprimieron. Lo correcto es que el programa nunca entregue más impresoras de las que hay (ni la misma impresora a dos personas), que se atienda por orden de llegada y que al final todas las impresoras queden libres.

| | Recurso de tipo básico | Recurso de tipo complejo |
|---|---|---|
| Qué se comparte | `int` con las impresoras libres (`libres = 1`) | `dict` impresora → usuario (`{"IMP-1": None, "IMP-2": "Ana"}`) |
| Tomar una impresora (`asignar`) | lee `libres`, pausa, escribe `libres - 1` | busca una impresora en `None`, pausa, escribe el nombre |
| Devolver la impresora (`liberar`) | lee `libres`, pausa, escribe `libres + 1` | lee el registro, pausa, escribe `None` |
| Situación inicial | `P` impresoras libres (`libres = P`) | `IMP-1` … `IMP-P`, todas en `None` (nadie anotado) |

Las dos operaciones son **secciones críticas**: consultan el recurso, esperan unos milisegundos (`pausa`, que representa el tiempo de procesar la decisión y hace visible la ventana del error) y lo actualizan.

#### La impresora física imprime un documento a la vez

El `int` y el `dict` son lo que el programa *cree*; las impresoras de verdad están en [src/impresoras_fisicas.py](src/impresoras_fisicas.py). Una impresora no mezcla documentos de personas distintas: si el programa se equivoca y se la entrega a varias personas, la primera imprime y las demás **esperan frente a ella**, en orden de llegada, hasta que termine. Esto es el aparato, no la sincronización del programa: las versiones sin candado siguen sin proteger el `int` ni el `dict`. Así el error de la condición de carrera se ve donde ocurre de verdad, en los datos: el programa entrega más impresoras de las que hay y termina creyendo tener impresoras que no existen.

### Sin sincronización: espera activa y condiciones de carrera

Sin un mecanismo de sincronización no existe forma de "dormir hasta que avisen". Si `asignar` no encuentra impresora, el hilo **vuelve a preguntar** cada pocos milisegundos (`reintento_ms`) hasta conseguir una: **espera activa**. A lo largo del ciclo aparecen estos fallos:

1. **Carrera al tomar**: dos o más personas revisan antes de que la otra actualice, todas ven la impresora libre y todas se la quedan: **el programa entrega más impresoras de las que hay**. Como la impresora imprime un documento a la vez, una imprime y las demás esperan frente a ella. En el contador se pierden restas; en la lista, un nombre queda escrito encima del otro. Con 3 personas y 1 impresora, las 3 se la quedan y al devolverla el contador termina en 3: **el programa cree tener 3 impresoras libres y solo hay 1**.
2. **Carrera al devolver**: cuando alguien devuelve la impresora, las personas que estaban preguntando la ven libre al mismo tiempo y vuelven a chocar. Si dos devuelven a la vez, se pierde una suma.
3. **Devoluciones inconsistentes** (lista con nombres): alguien borra de la lista una impresora que el registro ya atribuía a otra persona.
4. **Sin turnos**: no hay fila, así que se la queda quien pregunta en el momento justo, no quien lleva más tiempo esperando.
5. **El estado final puede verse bien y aun así haber estado roto**: en la lista todos terminan escribiendo `None`, y en el contador una resta perdida y una suma perdida se compensan. Por eso la validación mira la línea de tiempo (intervalos de uso y ventanas de las secciones críticas), no solo el estado final.

### Con sincronización: candado + fila de turnos (un semáforo con turnos)

Un mutex (`threading.Lock`) solo garantiza que entre un hilo a la vez a la sección crítica; no sirve para esperar a que haya impresora. Por eso las versiones sincronizadas usan el mutex, una **variable de condición** (`threading.Condition(self.mutex)`) y una **fila FIFO explícita por números de turno**, en [src/sincronizacion.py](src/sincronizacion.py):

- `asignar`: la persona toma su **número de turno** en el instante en que pide (antes de competir por el candado) y luego toma el candado; si no hay impresora libre **o alguien con un turno anterior todavía no ha obtenido la suya**, se duerme en la fila con `wait()` (suelta el candado mientras duerme). Solo el turno más bajo pendiente toma una impresora libre.
- `liberar`: toma el candado, devuelve la impresora y avisa a la fila con `notify_all()`; quien tiene el turno despierta, vuelve a comprobar y toma la impresora que se liberó (en la lista con nombres, la primera que esté libre en el registro).
- Si un hilo lleva demasiado tiempo esperando (`tiempo_limite`, cinco veces la duración estimada de la repetición), cede su turno y se rinde; la validación lo reporta como «agotó el tiempo máximo de espera», no como fallo de sincronización.

#### Por qué no `threading.Semaphore`

Contador de impresoras libres + candado + fila es exactamente un **semáforo contador con turnos**: *pedir* resta 1 (o espera si está en 0) y *devolver* suma 1 y avisa. Python trae `threading.Semaphore`, pero (1) no garantiza el orden de llegada, (2) no deja ver quién espera ni en qué puesto, y (3) escondería el contador dentro del semáforo, cuando el enunciado exige que el recurso compartido siga siendo el `int` o el `dict`. Con `Condition` el mutex, la sala de espera y la fila quedan a la vista y se pueden narrar paso a paso.

#### Orden de llegada

El orden de llegada es el instante en que cada persona **pide** la impresora (`t_solicitud`). Como el candado de CPython no reparte en orden estricto (cuando se suelta puede ganarlo alguien que acaba de llegar), el número de turno se toma *antes* de pedir el candado: quien pidió antes imprime antes aunque otra persona consiga el candado primero. Esa espera por el candado se muestra aparte en la interfaz ("quiere revisar, pero el candado está ocupado") y no es lo mismo que esperar en la fila por una impresora.

#### La lista con nombres empieza vacía

Las impresoras configuradas son todas las que hay y empiezan libres: con 1 impresora la lista es `{"IMP-1": None}` y al final debe volver a `{"IMP-1": None}`. Así la prueba es real: el estado final se compara con exactamente las impresoras que se pusieron, igual que el contador vuelve a `P`.

#### Respuesta a la retroalimentación

La retroalimentación de la presentación pedía *"acabar el ciclo: si la primera persona con impresora acaba, el resto debe poder usarlas en orden y completar el ciclo, en el caso simple y el complejo"*. Dónde verlo: el escenario recomendado **Fila y turnos con candado**, la **Fila de turnos** del panel y de la tabla técnica, los pasos "le toca a…", "devuelve… y avisa a la fila" y la lista de verificación del veredicto ("Las 3 personas imprimieron (Ana → Luis → María)", "Se respetó el orden de llegada", "Al final todas las impresoras quedaron libres"). Ejemplo con 3 personas y 1 impresora, con candado (tiempos aproximados):

| t (ms) | Quién tiene el candado | Fila de turnos | Qué pasa |
|---|---|---|---|
| 0 | Ana | — | Ana revisa (1 libre), resta 1 y empieza a imprimir 1 página |
| 12 | Luis | Luis | Luis revisa (0 libres) y se pone en la fila, puesto 1 |
| 13 | María | Luis, María | María revisa (0 libres) y se pone en la fila, puesto 2 |
| 35 | Ana | Luis, María | Ana terminó: suma 1 y avisa a la fila |
| 47 | Luis | María | Le toca a Luis: revisa (1 libre), resta 1 e imprime 2 páginas |
| 108 | Luis | María | Luis terminó: suma 1 y avisa |
| 123 | María | — | Le toca a María: imprime 3 páginas y devuelve; el contador vuelve a 1 |

## Interfaz de la aplicación

La solución se configura, ejecuta y visualiza desde una **interfaz web** hecha con **Flask** (backend en Python) y una página HTML con JavaScript sin frameworks (frontend). Está pensada para alguien que **no conoce el proyecto**: usa un lenguaje sencillo (personas, impresoras, candado, fila), guía en tres pasos, trae escenarios recomendados y cuenta paso a paso lo que hace cada hilo. Los términos técnicos (hilo, recurso compartido, sección crítica, condición de carrera, mutex, fila de turnos, semáforo, espera activa) aparecen junto a cada opción y en un glosario desplegable. La versión por consola (`src/main.py`) se mantiene.

### Ejecución

Requiere Python 3.9 o superior.

```bash
python3 -m venv .venv
source .venv/bin/activate        # En Windows: .venv\Scripts\activate
pip install -r requirements.txt
python src/app.py
```

Luego se abre **http://127.0.0.1:5050** en el navegador. El puerto se puede cambiar con la variable de entorno `PORT`.

Versión por consola (sin dependencias; argumentos opcionales: personas, impresoras libres, repeticiones):

```bash
python3 src/main.py 3 1 5
```

Pruebas automáticas de la validación y de las versiones sincronizadas:

```bash
python3 -m unittest discover -s tests -v
```

> En Windows con Python 3.9 o 3.10 la resolución de `time.sleep` es de unos 15 ms, así que las pausas y los reintentos se alargan; conviene usar Python 3.11 o superior, o subir la pausa a 40 ms y el tiempo por página a 60 ms en Opciones avanzadas.

### Estructura

| Archivo | Función |
|---|---|
| `src/bitacora.py` | Bitácora compartida: cada hilo anota operación, estado antes, resultado y estado después. |
| `src/recurso_basico.py` | Recurso de tipo básico (`int` con las impresoras libres): `asignar` y `liberar`, sin y con sincronización. |
| `src/recurso_complejo.py` | Recurso de tipo complejo (`dict` impresora → usuario): `asignar` y `liberar`, sin y con sincronización. |
| `src/sincronizacion.py` | Fila de turnos sobre `threading.Condition` (mutex + variable de condición + números de turno FIFO). |
| `src/impresoras_fisicas.py` | Las impresoras de verdad: cada una imprime un documento a la vez; quien llega mientras imprime otra persona espera frente a ella (orden de llegada). |
| `src/usuario.py` | Hilo `Usuario` (`threading.Thread`) con el ciclo completo: pedir, esperar, imprimir, devolver. |
| `src/simulacion.py` | Ejecuta las versiones, recoge la bitácora de cada hilo y valida el ciclo (carreras, solapes, orden, estado final). |
| `src/app.py` | Servidor Flask: página principal (`/`) y API `POST /api/simular`. |
| `src/templates/index.html`, `src/static/` | Interfaz web (HTML, CSS y JavaScript). |
| `src/main.py` | Versión por consola. |
| `tests/test_simulacion.py` | Pruebas de la validación con bitácoras sintéticas y prueba de humo de las versiones con candado. |

### Cómo se usa

![Pantalla inicial con los tres pasos](evidencias/interfaz_web_inicio.png)

1. **¿Cómo guarda el programa la información de las impresoras?** Se elige **Un contador** (recurso de tipo básico, `int`) o **Una lista con nombres** (recurso de tipo complejo, `dict`; al empezar todas las impresoras están libres).
2. **¿Protegemos el acceso con un candado?** Se elige **Sin candado** (sin sincronización: espera activa) o **Con candado y fila** (mutex + variable de condición: un semáforo con turnos).
3. **¿Cuántas personas y cuántas impresoras?** Con los botones **−** y **+** se elige el número de hilos (2 a 20) y de impresoras (1 a 10; todas empiezan libres).
4. Se presiona **▶ Simular**. Para ver las cuatro versiones a la vez se usa **Comparar las 4 combinaciones**.

Los **escenarios recomendados** configuran todo y simulan con un clic: *Dos personas chocan al tomar la impresora* (2 personas, 1 impresora, sin candado), *Chocan al devolverla* (3 personas que llegan cada 15 ms: dos esperan preguntando y, cuando la primera devuelve la impresora, las dos la ven libre a la vez) y *Fila y turnos con candado* (3 personas, lista con nombres: se forma la fila y la impresora pasa por turnos de Ana a Luis y de Luis a María).

En **Opciones avanzadas** están:

| Parámetro | Descripción | Rango (valor inicial) |
|---|---|---|
| Tiempo entre revisar y actualizar | Pausa dentro de la sección crítica. Con 0 ms el error casi nunca aparece; con 10 ms aparece siempre que no hay candado. | 0 – 100 ms (10) |
| Tiempo por página | Cuánto tarda cada página; las personas imprimen 1, 2 o 3 páginas (1 + i mod 3). | 1 – 200 ms (20) |
| Tiempo entre llegadas | 0 = todas llegan exactamente a la vez; 5 = una cada 5 ms (el orden de llegada es Ana, Luis, María…); con 15 ms se ve la carrera al devolver. | 0 – 100 ms (5) |
| Cada cuánto vuelve a preguntar | Sin candado no hay fila: cada cuánto insiste quien no encontró impresora. | 1 – 100 ms (5) |
| Repeticiones | Veces que se repite la simulación para comprobar que el resultado no es casualidad. Se muestra en detalle la primera repetición que salió mal (o la primera, si todas salen bien). | 1 – 200 (10) |

Si la combinación de parámetros tardaría más de 30 segundos, la página muestra un mensaje con el número máximo de repeticiones que caben.

### Visualización de la ejecución de los hilos

La simulación se **reproduce paso a paso**, de forma automática (con velocidad ajustable) o con los botones *Inicio*, *Anterior*, *Reproducir/Pausar*, *Siguiente* y *Final*. En cada paso se actualizan:

- **Información compartida:** el estado actual del recurso (el contador o la lista de impresoras). Debajo, el **cuadre**: impresoras reales, las que el programa cree libres (o marca ocupadas) y las que entregó en ese momento; si no cuadran aparece un aviso en rojo (*"No cuadra: el programa cree que hay 3 impresoras libres, pero solo hay 1 impresora"*, *"IMP-1 se la entregó a Ana, Luis y María, pero la lista solo dice María"*). Con candado también se ve quién tiene el candado y la **fila de turnos** (la lista de quienes esperan una impresora libre, en orden de llegada: la variable de condición; no es parte de la información de las impresoras, y esperar el candado es otra cosa que se muestra aparte). Sin candado se ve quién está preguntando una y otra vez.
- **Personas:** una tarjeta por hilo con su estado: quiere imprimir, esperando el candado, en la fila (puesto n), vuelve a preguntar (k veces), revisando, esperando frente a la impresora (imprime lo de otra persona), imprimiendo página k de n (con barra de avance), devolviendo la impresora, listo o se rindió.
- **¿Qué está pasando?:** la narración de cada operación, en el orden real en que ocurrió dentro de los hilos: revisa, se queda con la impresora, empieza a imprimir, termina y la devuelve, se pone en la fila, le toca el turno…

![Momento exacto de la condición de carrera](evidencias/interfaz_web_carrera.png)

Cuando dos personas están a la vez en la sección crítica (sobre la misma impresora, en la lista con nombres), la página lo marca en el paso correspondiente y explica qué se perdió: *"Luis revisó cuando Ana todavía no había restado: los dos vieron 1 impresora libre y los dos restaron 1… ¡Aquí ocurre la condición de carrera!"*, *"Ana y Luis devuelven a la vez: se perdió una suma"*, o *"IMP-2 estaba a nombre de Luis, no de Ana: Ana está liberando una impresora que el registro ya no le atribuye"*.

![Fila de turnos con candado](evidencias/interfaz_web_fila_escenario.png)

Al final aparece el **veredicto** con una lista de verificación: todas las personas imprimieron (y en qué orden), el programa nunca entregó más impresoras de las que hay (y quién tuvo que esperar frente a la impresora ocupada), se respetó el orden de llegada, el recurso volvió a su estado inicial (contador) o todas las impresoras quedaron libres (lista), y nadie cambió la información a la vez que otra persona. Si algo falló, el título dice qué fue (condición de carrera, orden no respetado, alguien se quedó sin imprimir…), se listan los problemas encontrados, cuántas de las repeticiones fallaron y un botón para **probar lo mismo con o sin candado**.

![Resultado final](evidencias/interfaz_web_resultado.png)

### Detalle técnico de los hilos

En **Ver detalle técnico de los hilos** se muestran los datos que pide el enunciado, para cada operación del ciclo:

| Dónde se ve | Requisito |
|---|---|
| Columna *Hilo* (nombre del hilo, persona e `ident`), chips *Hilo-N* de la narración y tarjetas de personas | c. Identificación de cada hilo |
| Columna *Operación solicitada*: el método real que el hilo pidió al recurso (`asignar("Ana")`, `liberar("Ana", "IMP-2")`) y la fase que representa cada renglón (consulta y actualización, espera en la fila con sus dos instantes —entra y sale—, consultas sin éxito, `imprimir(2 páginas)` sin tocar el recurso) | d. Operación solicitada |
| Columna *Estado antes* y los pasos "revisa: …" | e. Estado del recurso antes de la operación |
| Columna *Resultado* ("Obtuvo IMP-2", "Esperó en la fila (puesto 2) y le tocó el turno", "Esperó 20 ms frente a IMP-1: estaba imprimiendo lo de Ana", "Imprimió 2 páginas", "Devolvió IMP-2") y el estado de cada persona | f. Resultado de la operación |
| Columna *Estado después* (lo que cambió aparece resaltado) y los pasos "se queda con…" y "devuelve…" | g. Estado del recurso después de la operación |
| *Estado final del recurso compartido* (inicial → final), el último paso de la narración y la lista de verificación | h. Estado final del recurso compartido |

Con candado la tabla añade la columna **Fila de turnos** (quién esperaba en ese instante). La **línea de tiempo** muestra por hilo la espera (rayado: fila, candado, preguntando o frente a la impresora ocupada), las secciones críticas de `asignar` y `liberar` (sólido) y la impresión (claro): sin candado las secciones críticas se superponen; con candado van en serie y la fila avanza cuando alguien devuelve su impresora.

![Detalle técnico](evidencias/interfaz_web_tecnico.png)

### Validación del ciclo

Para cada repetición, [src/simulacion.py](src/simulacion.py) comprueba, a partir de la bitácora:

1. **Condición de carrera:** dos operaciones que modifican el recurso con ventanas `[consulta, actualización]` solapadas (en la lista con nombres, sobre la misma impresora).
2. **Impresoras entregadas de más:** el programa entregó impresora a más personas a la vez que impresoras hay (contador) o la misma impresora a dos personas con intervalos solapados (lista). La validación nombra a quienes tuvieron que esperar frente a la impresora ocupada; las impresiones de verdad nunca se solapan (lo comprueba `tests/test_simulacion.py`).
3. **Estado final:** el contador debe volver a su valor inicial; en la lista todas las impresoras deben quedar libres.
4. **Devoluciones:** nadie devuelve una impresora que el registro no le atribuye (lista).
5. **Orden de llegada:** nadie obtiene impresora mientras alguien que llegó antes sigue esperando (dos personas que entran en la misma carrera no cuentan aquí; eso ya es un solape).
6. **Todas imprimieron:** nadie se rindió por tiempo.

Con candado y fila, las dos versiones sincronizadas (contador y lista con nombres) pasan siempre las seis comprobaciones (`tests/test_simulacion.py` lo verifica con hilos reales, incluido el orden de atención por instante de solicitud); sin candado, con la pausa de 10 ms, fallan en prácticamente todas las repeticiones.

### Comparación de las cuatro versiones

![Comparación de las 4 combinaciones](evidencias/interfaz_web_comparacion.png)

Una matriz de 2 × 2 (contador / lista con nombres × sin candado / con candado y fila) muestra si cada versión funciona, en cuántas repeticiones hubo condición de carrera, impresoras entregadas de más, orden roto o estado final incorrecto, y un botón **Ver paso a paso** por celda.

### Identificación de la condición de carrera

En el escenario del proyecto (2 personas, 1 impresora) sin candado, Ana y Luis **revisan el contador antes de que el otro lo actualice**: los dos ven "hay 1 impresora libre", los dos restan 1 y los dos se quedan con la impresora. La impresora imprime un documento a la vez, así que Luis espera frente a ella mientras imprime Ana. Al devolverla, el contador termina en 2 aunque solo hay 1 impresora: el cuadre avisa *"el programa cree que hay 2 impresoras libres, pero solo hay 1 impresora"*. Con 3 personas termina en 3. En la lista con nombres, los dos anotan su nombre junto a `IMP-1` (solo queda el último) y, al devolverla, uno de los dos borra un nombre que ya no era el suyo. Con 3 personas que llegan cada 15 ms se ve además la carrera **al devolver**: Luis y María estaban preguntando una y otra vez, Ana devuelve la impresora y los dos la ven libre al mismo tiempo. Con candado y fila, Luis y María se ponen en la fila, Ana avisa al devolver y la impresora pasa primero a Luis y después a María; al final el contador vuelve a 1 y todas las impresoras quedan libres.

### API

`POST /api/simular` con un cuerpo JSON (todos los campos son opcionales):

```json
{
  "versiones": ["basico_sin", "basico_mutex", "complejo_sin", "complejo_mutex"],
  "usuarios": 2,
  "impresoras_libres": 1,
  "pausa_ms": 10,
  "tiempo_pagina_ms": 20,
  "llegada_ms": 5,
  "reintento_ms": 5,
  "repeticiones": 10
}
```

Por cada versión devuelve los `eventos` de cada hilo (`hilo`, `id_hilo`, `usuario`, `operacion` ∈ {`asignar`, `esperar`, `reintentar`, `imprimir`, `liberar`}, `antes`, `resultado`, `exito`, `despues`, `detalle` y los tiempos en ms), las `personas` (orden de llegada, páginas, instantes en que pidió, obtuvo, terminó y devolvió), los `choques` (pares de operaciones solapadas), `estado_inicial`, `estado_final`, `correcto`, `problemas` (con `tipo` y `texto`), `resumen` (lista de verificación) y la `estadistica` de las repeticiones. Las configuraciones inválidas responden `400` con `{"error": "..."}`.
