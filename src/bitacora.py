"""Bitácora compartida: cada hilo anota lo que hizo sobre el recurso.

La bitácora es una lista de diccionarios. ``list.append`` es atómico en
CPython (lo protege el GIL), así que registrar un evento no agrega ninguna
sincronización extra sobre el recurso compartido: las versiones "sin
sincronización" siguen sin estar protegidas.
"""

import threading
import time

# Pausa dentro de la sección crítica (entre consultar y actualizar). Hace
# visible la ventana en la que otro hilo puede colarse.
PAUSA_ASIGNACION = 0.01


def registrar(bitacora, operacion, antes, resultado, despues, t_inicio, detalle=None):
    """Agrega a la bitácora una operación hecha por el hilo actual.

    operacion: "asignar", "liberar", "esperar" o "imprimir".
    antes / despues: estado del recurso compartido antes y después (None si
    la operación no toca el recurso, como "imprimir").
    """
    if bitacora is None:
        return
    bitacora.append({
        "hilo": threading.current_thread().name,
        "operacion": operacion,
        "antes": antes,
        "resultado": resultado,
        "despues": despues,
        "detalle": detalle or {},
        "t_inicio": t_inicio,
        "t_fin": time.perf_counter(),
    })
