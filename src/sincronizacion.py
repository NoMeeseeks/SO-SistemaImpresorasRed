"""Mecanismo de sincronización de las versiones CON mutex.

Un mutex solo garantiza que un hilo a la vez entre a la sección crítica; no
sirve para *esperar a que haya una impresora libre* sin dar vueltas
consultando (espera activa). Para eso se usa una variable de condición
(``threading.Condition``), que combina el mutex con una "sala de espera":
``wait()`` duerme al hilo soltando el mutex y ``notify_all()`` despierta a
los que esperan para que vuelvan a comprobar.

Para que el orden de atención sea el de llegada (FIFO) y pueda mostrarse, la
fila se lleva de forma explícita en una ``deque``: solo el primero de la fila
puede tomar una impresora libre. Candado + fila + contador de libres forman
un semáforo contador con turnos: pedir = restar 1 (o esperar si está en 0),
devolver = sumar 1 y avisar. Python trae ``threading.Semaphore``, pero no
garantiza el orden de llegada ni deja ver la fila; por eso aquí la fila es
explícita y el ``int`` o el ``dict`` siguen siendo el recurso compartido que
exige el enunciado.
"""

import collections
import time

from bitacora import registrar


class FilaDeEspera:
    """Cola FIFO de hilos que esperan una impresora, sobre una variable de condición."""

    def __init__(self, condicion):
        self.condicion = condicion          # threading.Condition sobre el mutex del recurso
        self.nombres = collections.deque()  # quién espera, en orden de llegada

    def esperar_turno(self, recurso, usuario, bitacora=None, limite=None):
        """Espera hasta que sea el turno de `usuario` y haya impresora libre.

        Debe llamarse con el mutex adquirido. Devuelve True cuando puede
        asignar (el mutex sigue adquirido) o False si venció `limite`
        (instante absoluto de time.perf_counter) y el hilo se rindió.
        """
        if recurso.hay_libres() and not self.nombres:
            return True                      # Nadie delante y hay impresora: no espera.

        fila_antes = list(self.nombres)      # Quiénes están delante.
        self.nombres.append(usuario)
        posicion = len(self.nombres)
        t_inicio = time.perf_counter()
        antes = recurso.estado()

        while not recurso.hay_libres() or self.nombres[0] != usuario:
            restante = None if limite is None else limite - time.perf_counter()
            if restante is not None and restante <= 0:
                vencio = True
            else:
                vencio = not self.condicion.wait(restante)   # Suelta el mutex mientras duerme.
            if vencio:
                # Antes de rendirse vuelve a mirar: el aviso pudo llegar justo al vencer.
                if recurso.hay_libres() and self.nombres[0] == usuario:
                    break
                # Se rinde: sale de la fila y deja pasar al siguiente.
                self.nombres.remove(usuario)
                self.condicion.notify_all()
                registrar(bitacora, "esperar", antes, False, recurso.estado(), t_inicio,
                          {"posicion": posicion, "rindio": True, "fila_antes": fila_antes,
                           "espera_s": round(time.perf_counter() - t_inicio, 3)})
                return False

        self.nombres.popleft()
        # Imprescindible: si se devolvieron dos impresoras seguidas, el segundo de
        # la fila pudo despertar antes que el primero, ver que no era su turno y
        # volver a dormir; ahora que el primero ya salió, hay que avisarle.
        self.condicion.notify_all()
        registrar(bitacora, "esperar", antes, True, recurso.estado(), t_inicio,
                  {"posicion": posicion, "rindio": False, "fila_antes": fila_antes})
        return True

    def avisar(self):
        """Despierta a los que esperan (tras liberar una impresora)."""
        self.condicion.notify_all()

    def en_espera(self):
        return list(self.nombres)
