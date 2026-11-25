"""Mecanismo de sincronización de las versiones CON mutex.

Un mutex solo garantiza que un hilo a la vez entre a la sección crítica; no
sirve para *esperar a que haya una impresora libre* sin dar vueltas
consultando (espera activa). Para eso se usa una variable de condición
(``threading.Condition``), que combina el mutex con una "sala de espera":
``wait()`` duerme al hilo soltando el mutex y ``notify_all()`` despierta a
los que esperan para que vuelvan a comprobar.

Para que el orden de atención sea el de llegada (FIFO) y pueda mostrarse, la
fila se lleva de forma explícita con números de turno: cada hilo toma su
turno en el instante en que pide la impresora (antes de competir por el
mutex, que en Python no reparte por orden de llegada) y solo el turno más
bajo pendiente puede tomar una impresora libre. Candado + fila + contador
de libres forman un semáforo contador con turnos: pedir = restar 1 (o
esperar si está en 0), devolver = sumar 1 y avisar. Python trae
``threading.Semaphore``, pero no garantiza el orden de llegada ni deja ver la
fila; por eso aquí la fila es explícita y el ``int`` o el ``dict`` siguen
siendo el recurso compartido que exige el enunciado.
"""

import itertools
import time

from bitacora import registrar


class _Rendido:
    """Valor (falso) que devuelve `asignar` cuando el hilo se rindió en la fila."""

    def __bool__(self):
        return False

    def __repr__(self):
        return "RENDIDO"


RENDIDO = _Rendido()


class FilaDeEspera:
    """Fila FIFO (por número de turno) de hilos que esperan una impresora."""

    def __init__(self, condicion):
        self.condicion = condicion          # threading.Condition sobre el mutex del recurso
        self._turnos = itertools.count(1)   # next() es atómico en CPython (GIL)
        self.nombres = {}                   # turno -> nombre de quien lo tomó
        self.por_atender = 1                # turno más bajo que todavía no obtuvo impresora
        self.abandonados = set()            # turnos de quienes se rindieron
        self.dormidos = {}                  # turno -> nombre de quienes esperan en la fila

    def tomar_turno(self, usuario):
        """Se llama ANTES de pedir el mutex: el orden de llegada es el de pedir."""
        turno = next(self._turnos)
        self.nombres[turno] = usuario
        return turno

    def delante_de(self, turno):
        """Nombres con turno anterior que todavía no obtuvieron impresora."""
        return [self.nombres[t] for t in range(self.por_atender, turno)
                if t not in self.abandonados and t in self.nombres]

    def es_su_turno(self, turno):
        return turno == self.por_atender

    def esperar_turno(self, recurso, usuario, turno, bitacora=None, limite=None):
        """Espera hasta que sea el turno de `usuario` y haya impresora libre.

        Debe llamarse con el mutex adquirido. Devuelve True cuando puede
        asignar (el mutex sigue adquirido) o False si venció `limite`
        (instante absoluto de time.perf_counter) y el hilo se rindió.
        """
        if self.es_su_turno(turno) and recurso.hay_libres():
            return True                      # Nadie delante y hay impresora: no espera.

        delante = self.delante_de(turno)
        posicion = len(delante) + 1
        self.dormidos[turno] = usuario
        t_inicio = time.perf_counter()
        antes = recurso.estado()
        detalle = {"turno": turno, "posicion": posicion, "delante": delante}

        while not (self.es_su_turno(turno) and recurso.hay_libres()):
            restante = None if limite is None else limite - time.perf_counter()
            if restante is not None and restante <= 0:
                vencio = True
            else:
                vencio = not self.condicion.wait(restante)   # Suelta el mutex mientras duerme.
            if vencio:
                # Antes de rendirse vuelve a mirar: el aviso pudo llegar justo al vencer.
                if self.es_su_turno(turno) and recurso.hay_libres():
                    break
                # Se rinde: cede su turno y deja pasar al siguiente.
                del self.dormidos[turno]
                self._abandonar(turno)
                self.condicion.notify_all()
                registrar(bitacora, "esperar", antes, False, recurso.estado(), t_inicio,
                          dict(detalle, rindio=True,
                               espera_s=round(time.perf_counter() - t_inicio, 3)))
                return False

        del self.dormidos[turno]
        registrar(bitacora, "esperar", antes, True, recurso.estado(), t_inicio,
                  dict(detalle, rindio=False))
        return True

    def avanzar(self, turno):
        """Consume el turno de quien acaba de obtener impresora (con el mutex adquirido).

        Imprescindible avisar aquí: si se devolvieron dos impresoras seguidas,
        el segundo de la fila pudo despertar antes que el primero, ver que no
        era su turno y volver a dormir; ahora que el primero ya pasó, hay que
        despertarlo de nuevo.
        """
        self.por_atender = turno + 1
        self._saltar_abandonados()
        self.condicion.notify_all()

    def avisar(self):
        """Despierta a los que esperan (tras devolver una impresora)."""
        self.condicion.notify_all()

    def en_espera(self):
        """Nombres en la fila, en orden de turno."""
        return [self.dormidos[t] for t in sorted(self.dormidos)]

    def _abandonar(self, turno):
        self.abandonados.add(turno)
        self._saltar_abandonados()

    def _saltar_abandonados(self):
        while self.por_atender in self.abandonados:
            self.abandonados.discard(self.por_atender)
            self.por_atender += 1
