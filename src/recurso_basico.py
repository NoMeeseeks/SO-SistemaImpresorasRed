import threading
import time

PAUSA_ASIGNACION = 0.01


class ContadorImpresoras:
    """Versión SIN sincronización: un entero con las impresoras libres."""

    def __init__(self, impresoras_libres):
        self.impresoras_libres = impresoras_libres

    def asignar(self, usuario):
        # --- INICIO SECCIÓN CRÍTICA (consulta, validación, actualización) ---
        libres = self.impresoras_libres
        if libres > 0:
            time.sleep(PAUSA_ASIGNACION)
            self.impresoras_libres = libres - 1
            # --- FIN SECCIÓN CRÍTICA ---
            return True
        return False

    def liberar(self):
        self.impresoras_libres += 1


class ContadorImpresorasSincronizado(ContadorImpresoras):
    """Versión CON sincronización usando un mutex."""

    def __init__(self, impresoras_libres):
        super().__init__(impresoras_libres)
        # Mutex: solo un hilo a la vez puede usar el contador.
        self.mutex = threading.Lock()

    def asignar(self, usuario):
        self.mutex.acquire()            # Se adquiere antes de consultar.
        try:
            return super().asignar(usuario)
        finally:
            self.mutex.release()        # Se libera después de actualizar.

    def liberar(self):
        with self.mutex:                # Se adquiere y libera automáticamente.
            super().liberar()
