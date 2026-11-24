import threading
import time

from recurso_basico import PAUSA_ASIGNACION, _registrar


class RegistroImpresoras:
    """Versión SIN sincronización: diccionario impresora -> usuario (None = libre)."""

    def __init__(self, impresoras, pausa=PAUSA_ASIGNACION):
        self.impresoras = impresoras
        self.pausa = pausa

    def estado(self):
        return dict(self.impresoras)

    def buscar_libre(self):
        for nombre, usuario in self.impresoras.items():
            if usuario is None:
                return nombre
        return None

    def asignar(self, usuario, bitacora=None):
        t_inicio = time.perf_counter()
        # --- INICIO SECCIÓN CRÍTICA (consulta, validación, actualización) ---
        antes = self.estado()
        impresora = self.buscar_libre()
        if impresora is not None:
            time.sleep(self.pausa)
            self.impresoras[impresora] = usuario
        # --- FIN SECCIÓN CRÍTICA ---
        _registrar(bitacora, "asignar", antes, impresora,
                   self.estado(), t_inicio)
        return impresora

    def liberar(self, impresora):
        self.impresoras[impresora] = None


class RegistroImpresorasSincronizado(RegistroImpresoras):
    """Versión CON sincronización usando un mutex."""

    def __init__(self, impresoras, pausa=PAUSA_ASIGNACION):
        super().__init__(impresoras, pausa)
        # Mutex: solo un hilo a la vez puede usar el diccionario.
        self.mutex = threading.Lock()

    def asignar(self, usuario, bitacora=None):
        self.mutex.acquire()            # Se adquiere antes de buscar.
        try:
            return super().asignar(usuario, bitacora)
        finally:
            self.mutex.release()        # Se libera después de actualizar.

    def liberar(self, impresora):
        with self.mutex:                # Se adquiere y libera automáticamente.
            super().liberar(impresora)
