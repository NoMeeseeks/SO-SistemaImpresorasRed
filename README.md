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

## Interfaz de la aplicación

La solución concurrente se configura, ejecuta y visualiza desde una **interfaz web** hecha con **Flask** (backend en Python) y una página HTML con JavaScript sin frameworks (frontend). La página está pensada para alguien que **no conoce el proyecto**: usa un lenguaje sencillo (personas, impresoras, candado), guía al usuario en tres pasos y cuenta paso a paso lo que hace cada hilo. Los términos técnicos (hilo, recurso compartido, sección crítica, condición de carrera, mutex) aparecen junto a cada opción y en un glosario desplegable. La versión por consola (`src/main.py`) se mantiene.

### Ejecución

Requiere Python 3.9 o superior.

```bash
python3 -m venv .venv
source .venv/bin/activate        # En Windows: .venv\Scripts\activate
pip install -r requirements.txt
python src/app.py
```

Luego se abre **http://127.0.0.1:5050** en el navegador. El puerto se puede cambiar con la variable de entorno `PORT`.

Versión por consola (sin dependencias):

```bash
python3 src/main.py
```

### Estructura

| Archivo | Función |
|---|---|
| `src/recurso_basico.py` | Recurso de tipo básico (`int` con las impresoras libres), sin y con mutex. |
| `src/recurso_complejo.py` | Recurso de tipo complejo (`dict` impresora → usuario), sin y con mutex. |
| `src/usuario.py` | Hilo `Usuario` (`threading.Thread`) que solicita una impresora. |
| `src/simulacion.py` | Ejecuta las versiones, recoge la bitácora de cada hilo y valida el estado final. |
| `src/app.py` | Servidor Flask: página principal (`/`) y API `POST /api/simular`. |
| `src/templates/index.html`, `src/static/` | Interfaz web (HTML, CSS y JavaScript). |
| `src/main.py` | Versión por consola. |

### Cómo se usa

![Pantalla inicial con los tres pasos](evidencias/interfaz_web_inicio.png)

1. **¿Cómo guarda el programa la información de las impresoras?** Se elige **Un contador** (recurso de tipo básico, `int`) o **Una lista con nombres** (recurso de tipo complejo, `dict`; `IMP-1` ya la usa Pedro).
2. **¿Protegemos el acceso con un candado?** Se elige **Sin candado** (sin sincronización) o **Con candado** (mutex, `threading.Lock`).
3. **¿Cuántas personas y cuántas impresoras libres?** Con los botones **−** y **+** se elige el número de hilos (2 a 20) y de impresoras libres (0 a 10). Se recomienda empezar con 2 personas y 1 impresora.
4. Se presiona **▶ Simular**. Para ver las cuatro versiones a la vez se usa **Comparar las 4 combinaciones**.

En **Opciones avanzadas** están:

| Parámetro | Descripción | Rango |
|---|---|---|
| Tiempo entre revisar y actualizar | Pausa dentro de la sección crítica. Con 0 ms la condición de carrera casi nunca aparece; con 10 ms aparece siempre que no hay candado. | 0 – 100 ms |
| Repeticiones | Veces que se repite la simulación para comprobar que el resultado no es casualidad. | 1 – 200 |

Si la combinación de parámetros tardaría más de 30 segundos, la página muestra un mensaje de error.

### Visualización de la ejecución de los hilos

La simulación se **reproduce paso a paso**, de forma automática o con los botones *Inicio*, *Anterior*, *Reproducir/Pausar*, *Siguiente* y *Final*. En cada paso se actualizan:

- **Información compartida:** el estado actual del recurso (el contador o la lista de impresoras). Con candado también se ve quién lo tiene.
- **Personas:** una tarjeta por hilo con su estado: quiere imprimir, esperando el candado, revisando, tiene una impresora o sin impresora.
- **¿Qué está pasando?:** la narración de cada operación, en el orden real en que ocurrió dentro de los hilos.

![Momento exacto de la condición de carrera](evidencias/interfaz_web_carrera.png)

Cuando un hilo revisa el recurso mientras otro ya lo revisó pero todavía no lo actualizó, la página lo marca: **"¡Aquí ocurre la condición de carrera!"**. Al final aparece el veredicto (*Todo salió bien* o *Algo salió mal: condición de carrera*) con una explicación sencilla, los problemas encontrados, cuántas de las repeticiones fallaron y un botón para **probar lo mismo con o sin candado**.

![Resultado final y detalle técnico](evidencias/interfaz_web_resultado.png)

En **Ver detalle técnico de los hilos** se muestran los datos que pide el enunciado:

| Dónde se ve | Requisito |
|---|---|
| Columna *Hilo* (nombre del hilo, persona e `ident`), chips *Hilo-N* de la narración | c. Identificación de cada hilo |
| Columna *Operación solicitada* (`asignar("Ana")`) | d. Operación solicitada |
| Columna *Estado antes* y el paso "revisa la información: …" | e. Estado del recurso antes de la operación |
| Columna *Resultado* y el estado de cada persona | f. Resultado de la operación |
| Columna *Estado después* (lo que cambió aparece resaltado) y el paso "se queda con … y …" | g. Estado del recurso después de la operación |
| *Estado final del recurso compartido* (inicial → final) e *Información compartida* en el último paso | h. Estado final del recurso compartido |

También hay una **línea de tiempo**: sin mutex las barras de los hilos se superponen (están en la sección crítica a la vez); con mutex aparecen en serie y la zona rayada muestra cuánto esperó cada hilo el `threading.Lock`.

![Misma simulación con candado](evidencias/interfaz_web_con_candado.png)

### Comparación de las cuatro versiones

![Comparación de las 4 combinaciones](evidencias/interfaz_web_comparacion.png)

Una matriz de 2 × 2 (contador / lista con nombres × sin candado / con candado) muestra si cada versión funciona, cuántas de las repeticiones salieron mal y cuántas personas recibieron impresora frente a lo correcto. Cada celda tiene un botón **Ver paso a paso**. Con 10 ms de pausa, las versiones sin candado fallan el 100 % de las veces y las versiones con candado el 0 %, lo que evalúa el mecanismo de sincronización.

### Identificación de la condición de carrera

En el escenario del proyecto (2 personas, 1 impresora libre) sin candado, Luis y Ana **revisan el recurso antes de que el otro lo actualice**, así que los dos ven "hay 1 impresora libre" (o "IMP-2 está libre") y los dos se quedan con ella. En el recurso básico el contador termina en 0 tras dos asignaciones: se perdió una actualización. En el complejo `IMP-2` queda registrada a nombre de una sola persona, aunque se entregó a las dos. Con candado, la segunda persona espera su turno, revisa el estado ya actualizado ("no hay impresoras libres") y recibe "Sin impresora, debe esperar".

### API

`POST /api/simular` con un cuerpo JSON (todos los campos son opcionales):

```json
{
  "versiones": ["basico_sin", "basico_mutex", "complejo_sin", "complejo_mutex"],
  "usuarios": 2,
  "impresoras_libres": 1,
  "pausa_ms": 10,
  "repeticiones": 20
}
```

Por cada versión devuelve los eventos de cada hilo (`hilo`, `id_hilo`, `usuario`, `operacion`, `antes`, `resultado`, `despues` y los tiempos en ms), `estado_inicial`, `estado_final`, `correcto`, `problemas` y la `estadistica` de las repeticiones.
