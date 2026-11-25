import threading
import time

from bitacora import PAUSA_ASIGNACION, registrar
from sincronizacion import RENDIDO, FilaDeEspera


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

    def hay_libres(self):
        return self.buscar_libre() is not None

    def asignar(self, usuario, bitacora=None, limite=None):
        """Un intento de obtener una impresora. Devuelve su nombre o None."""
        t_inicio = time.perf_counter()
        # --- INICIO SECCIÓN CRÍTICA (consulta, validación, actualización) ---
        antes = self.estado()                    # consulta
        impresora = self.buscar_libre()          # validación
        if impresora is not None:
            time.sleep(self.pausa)
            self.impresoras[impresora] = usuario # actualización
        # --- FIN SECCIÓN CRÍTICA ---
        despues = self.estado() if impresora is not None else antes   # Sin cambios: no se copia otra vez.
        registrar(bitacora, "asignar", antes, impresora, despues, t_inicio)
        return impresora

    def liberar(self, usuario, impresora, bitacora=None):
        """Devuelve la impresora: la marca como libre (leer, pausa, escribir)."""
        t_inicio = time.perf_counter()
        # --- INICIO SECCIÓN CRÍTICA (consulta, actualización) ---
        antes = self.estado()                    # consulta
        time.sleep(self.pausa)
        self.impresoras[impresora] = None        # actualización
        # --- FIN SECCIÓN CRÍTICA ---
        registrar(bitacora, "liberar", antes, impresora, self.estado(), t_inicio,
                  {"impresora": impresora, "dueno_registrado": antes.get(impresora)})


class RegistroImpresorasSincronizado(RegistroImpresoras):
    """Versión CON sincronización: mutex + variable de condición + fila FIFO."""

    def __init__(self, impresoras, pausa=PAUSA_ASIGNACION):
        super().__init__(impresoras, pausa)
        self.mutex = threading.Lock()                       # Un hilo a la vez en el diccionario.
        self.condicion = threading.Condition(self.mutex)    # Sala de espera sobre el mutex.
        self.fila = FilaDeEspera(self.condicion)            # Orden de llegada.

    def asignar(self, usuario, bitacora=None, limite=None):
        """Bloquea hasta obtener una impresora (o hasta vencer `limite`)."""
        turno = self.fila.tomar_turno(usuario)              # El orden de llegada es el de pedir.
        with self.mutex:                                    # Adquiere el mutex.
            if not self.fila.esperar_turno(self, usuario, turno, bitacora, limite):
                return RENDIDO                              # Se rindió.
            impresora = super().asignar(usuario, bitacora)  # Sección crítica protegida.
            self.fila.avanzar(turno)                        # Le toca al siguiente turno.
            return impresora

    def liberar(self, usuario, impresora, bitacora=None):
        with self.mutex:
            super().liberar(usuario, impresora, bitacora)
            self.fila.avisar()                              # Despierta a los que esperan.
