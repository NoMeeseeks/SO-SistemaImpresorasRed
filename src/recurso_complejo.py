import threading
import time

PAUSA_ASIGNACION = 0.01


class RegistroImpresoras:
    """Versión SIN sincronización: diccionario impresora -> usuario (None = libre)."""

    def __init__(self, impresoras):
        self.impresoras = impresoras

    def buscar_libre(self):
        for nombre, usuario in self.impresoras.items():
            if usuario is None:
                return nombre
        return None

    def asignar(self, usuario):
        # --- INICIO SECCIÓN CRÍTICA (consulta, validación, actualización) ---
        impresora = self.buscar_libre()
        if impresora is not None:
            time.sleep(PAUSA_ASIGNACION)
            self.impresoras[impresora] = usuario
            # --- FIN SECCIÓN CRÍTICA ---
            return impresora
        return None

    def liberar(self, impresora):
        self.impresoras[impresora] = None


class RegistroImpresorasSincronizado(RegistroImpresoras):
    """Versión CON sincronización usando un mutex."""

    def __init__(self, impresoras):
        super().__init__(impresoras)
        # Mutex: solo un hilo a la vez puede usar el diccionario.
        self.mutex = threading.Lock()

    def asignar(self, usuario):
        self.mutex.acquire()            # Se adquiere antes de buscar.
        try:
            return super().asignar(usuario)
        finally:
            self.mutex.release()        # Se libera después de actualizar.

    def liberar(self, impresora):
        with self.mutex:                # Se adquiere y libera automáticamente.
            super().liberar(impresora)
