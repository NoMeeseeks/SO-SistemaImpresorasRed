"""Las impresoras de verdad (el aparato), no la información del programa.

Una impresora imprime un documento a la vez: si una persona llega y la
impresora está imprimiendo lo de otra, espera frente a ella hasta que
termine. Esto NO es la sincronización del programa: el ``int`` o el ``dict``
siguen sin protección en las versiones "sin candado". Es cómo funciona el
aparato. Por eso, aunque el programa se equivoque y entregue la misma
impresora a varias personas, los documentos nunca se mezclan: el error se ve
en los datos (el programa cree tener impresoras que no tiene) y en las
personas que esperan frente a una impresora que el programa les dio como
libre.
"""

import itertools
import threading


class ImpresorasFisicas:

    def __init__(self, nombres):
        self._condicion = threading.Condition()
        self.en_uso = {nombre: None for nombre in nombres}   # impresora -> quién imprime ahora
        self._turnos = itertools.count(1)
        self._esperando = {}                                 # turno -> (impresora que espera o None, quién)

    def _libre(self, preferida):
        if preferida is not None:
            return preferida if self.en_uso[preferida] is None else None
        return next((n for n, u in self.en_uso.items() if u is None), None)

    def _le_toca(self, turno, preferida):
        """Impresora que puede usar quien tiene `turno`, o None si debe seguir esperando.

        Frente a la impresora se respeta el orden de llegada (como la cola de
        una impresora real): nadie pasa delante de quien llegó antes y espera
        esa misma impresora.
        """
        impresora = self._libre(preferida)
        if impresora is None:
            return None
        if self._delante(turno, impresora):
            return None
        return impresora

    def _delante(self, turno, impresora):
        """Quienes llegaron antes que `turno` y esperan `impresora` (o cualquiera)."""
        return [quien for otro, (quiere, quien) in sorted(self._esperando.items())
                if otro < turno and quiere in (None, impresora)]

    def ocupar(self, usuario, preferida=None):
        """Espera hasta poder imprimir. Devuelve (impresora, quiénes imprimían al llegar).

        `preferida` es la impresora que el programa le asignó (lista con
        nombres). Con el contador el programa no sabe cuál es: la persona usa
        la primera impresora que esté sin imprimir.
        """
        with self._condicion:
            turno = next(self._turnos)
            impresora = self._le_toca(turno, preferida)
            ocupada_por = []
            if impresora is None:
                if preferida is not None:
                    ocupada_por = [u for u in [self.en_uso[preferida]] if u is not None]
                else:
                    ocupada_por = [u for u in self.en_uso.values() if u is not None]
                if not ocupada_por:
                    # Recién quedó libre, pero alguien que llegó antes está por usarla.
                    libre = self._libre(preferida)
                    ocupada_por = self._delante(turno, libre)
                self._esperando[turno] = (preferida, usuario)
                while impresora is None:
                    self._condicion.wait()
                    impresora = self._le_toca(turno, preferida)
                del self._esperando[turno]
            self.en_uso[impresora] = usuario
            return impresora, ocupada_por

    def soltar(self, impresora):
        with self._condicion:
            self.en_uso[impresora] = None
            self._condicion.notify_all()
