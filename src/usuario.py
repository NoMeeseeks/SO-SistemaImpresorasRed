import threading
import time


class Usuario(threading.Thread):
    """Hilo que intenta obtener una impresora del recurso compartido."""

    def __init__(self, nombre, recurso, barrera, bitacora=None, nombre_hilo=None):
        super().__init__(name=nombre_hilo)
        self.nombre = nombre
        self.recurso = recurso
        self.barrera = barrera
        self.bitacora = bitacora
        self.resultado = None
        self.t_solicitud = None     # Cuándo pidió la impresora.
        self.t_respuesta = None     # Cuándo recibió la respuesta.

    def run(self):
        self.barrera.wait()
        self.t_solicitud = time.perf_counter()
        self.resultado = self.recurso.asignar(self.nombre, self.bitacora)
        self.t_respuesta = time.perf_counter()
