import threading


class Usuario(threading.Thread):
    """Hilo que intenta obtener una impresora del recurso compartido."""

    def __init__(self, nombre, recurso, barrera):
        super().__init__()
        self.nombre = nombre
        self.recurso = recurso
        self.barrera = barrera
        self.resultado = None

    def run(self):
        self.barrera.wait()
        self.resultado = self.recurso.asignar(self.nombre)
