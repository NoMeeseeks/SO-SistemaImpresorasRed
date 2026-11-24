import threading
import time

PAUSA_ASIGNACION = 0.01


def _registrar(bitacora, operacion, antes, resultado, despues, t_inicio):
    """Agrega a la bitácora lo que hizo el hilo actual sobre el recurso.

    La bitácora es una lista; list.append es atómico en CPython, así que
    registrar no agrega ninguna sincronización extra sobre el recurso.
    """
    if bitacora is None:
        return
    bitacora.append({
        "hilo": threading.current_thread().name,
        "operacion": operacion,
        "antes": antes,
        "resultado": resultado,
        "despues": despues,
        "t_inicio": t_inicio,
        "t_fin": time.perf_counter(),
    })


class ContadorImpresoras:
    """Versión SIN sincronización: un entero con las impresoras libres."""

    def __init__(self, impresoras_libres, pausa=PAUSA_ASIGNACION):
        self.impresoras_libres = impresoras_libres
        self.pausa = pausa

    def estado(self):
        return self.impresoras_libres

    def asignar(self, usuario, bitacora=None):
        t_inicio = time.perf_counter()
        # --- INICIO SECCIÓN CRÍTICA (consulta, validación, actualización) ---
        libres = self.impresoras_libres
        exito = False
        if libres > 0:
            time.sleep(self.pausa)
            self.impresoras_libres = libres - 1
            exito = True
        # --- FIN SECCIÓN CRÍTICA ---
        _registrar(bitacora, "asignar", libres, exito,
                   self.impresoras_libres, t_inicio)
        return exito

    def liberar(self):
        self.impresoras_libres += 1


class ContadorImpresorasSincronizado(ContadorImpresoras):
    """Versión CON sincronización usando un mutex."""

    def __init__(self, impresoras_libres, pausa=PAUSA_ASIGNACION):
        super().__init__(impresoras_libres, pausa)
        # Mutex: solo un hilo a la vez puede usar el contador.
        self.mutex = threading.Lock()

    def asignar(self, usuario, bitacora=None):
        self.mutex.acquire()            # Se adquiere antes de consultar.
        try:
            return super().asignar(usuario, bitacora)
        finally:
            self.mutex.release()        # Se libera después de actualizar.

    def liberar(self):
        with self.mutex:                # Se adquiere y libera automáticamente.
            super().liberar()
