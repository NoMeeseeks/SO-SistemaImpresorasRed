import threading
import time

from bitacora import PAUSA_ASIGNACION, registrar
from sincronizacion import RENDIDO, FilaDeEspera


class ContadorImpresoras:
    """Versión SIN sincronización: un entero con las impresoras libres."""

    def __init__(self, impresoras_libres, pausa=PAUSA_ASIGNACION):
        self.impresoras_libres = impresoras_libres
        self.pausa = pausa

    def estado(self):
        return self.impresoras_libres

    def hay_libres(self):
        return self.impresoras_libres > 0

    def asignar(self, usuario, bitacora=None, limite=None):
        """Un intento de obtener una impresora. Devuelve True si la obtuvo.

        Sin sincronización no bloquea: si no hay impresora devuelve False y
        el hilo tendrá que volver a intentarlo (espera activa).
        """
        t_inicio = time.perf_counter()
        # --- INICIO SECCIÓN CRÍTICA (consulta, validación, actualización) ---
        libres = self.impresoras_libres          # consulta
        exito = False
        if libres > 0:                           # validación
            time.sleep(self.pausa)
            self.impresoras_libres = libres - 1  # actualización
            exito = True
        # --- FIN SECCIÓN CRÍTICA ---
        registrar(bitacora, "asignar", libres, exito, self.impresoras_libres, t_inicio)
        return exito

    def liberar(self, usuario, impresora, bitacora=None):
        """Devuelve la impresora: suma 1 al contador (leer, pausa, escribir)."""
        t_inicio = time.perf_counter()
        # --- INICIO SECCIÓN CRÍTICA (consulta, actualización) ---
        libres = self.impresoras_libres          # consulta
        time.sleep(self.pausa)
        self.impresoras_libres = libres + 1      # actualización
        # --- FIN SECCIÓN CRÍTICA ---
        registrar(bitacora, "liberar", libres, True, self.impresoras_libres, t_inicio)


class ContadorImpresorasSincronizado(ContadorImpresoras):
    """Versión CON sincronización: mutex + variable de condición + fila FIFO."""

    def __init__(self, impresoras_libres, pausa=PAUSA_ASIGNACION):
        super().__init__(impresoras_libres, pausa)
        self.mutex = threading.Lock()                       # Un hilo a la vez en el contador.
        self.condicion = threading.Condition(self.mutex)    # Sala de espera sobre el mutex.
        self.fila = FilaDeEspera(self.condicion)            # Orden de llegada.

    def asignar(self, usuario, bitacora=None, limite=None):
        """Bloquea hasta obtener una impresora (o hasta vencer `limite`)."""
        turno = self.fila.tomar_turno(usuario)              # El orden de llegada es el de pedir.
        with self.mutex:                                    # Adquiere el mutex.
            if not self.fila.esperar_turno(self, usuario, turno, bitacora, limite):
                return RENDIDO                              # Se rindió.
            exito = super().asignar(usuario, bitacora)      # Sección crítica protegida.
            self.fila.avanzar(turno)                        # Le toca al siguiente turno.
            return exito
        # El mutex se libera automáticamente al salir del `with`.

    def liberar(self, usuario, impresora, bitacora=None):
        with self.mutex:
            super().liberar(usuario, impresora, bitacora)
            self.fila.avisar()                              # Despierta a los que esperan.
