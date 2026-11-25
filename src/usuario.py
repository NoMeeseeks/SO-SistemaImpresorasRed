import threading
import time

from bitacora import registrar
from sincronizacion import RENDIDO


class Usuario(threading.Thread):
    """Hilo que completa el ciclo: pedir, esperar, imprimir y devolver la impresora."""

    def __init__(self, nombre, recurso, barrera, bitacora=None, nombre_hilo=None,
                 paginas=1, tiempo_pagina=0.02, reintento=0.005, llegada=0.0,
                 tiempo_limite=10.0, impresora_inicial=None):
        super().__init__(name=nombre_hilo)
        self.nombre = nombre
        self.recurso = recurso
        self.barrera = barrera
        self.bitacora = bitacora
        self.paginas = paginas              # Cuánto imprime (duración = páginas * tiempo_pagina).
        self.tiempo_pagina = tiempo_pagina
        self.reintento = reintento          # Espera entre intentos cuando el recurso no bloquea.
        self.llegada = llegada              # Retraso tras la barrera (llegada escalonada).
        self.tiempo_limite = tiempo_limite  # Tope de espera antes de rendirse.
        self.impresora_inicial = impresora_inicial  # Ya tenía esta impresora al empezar.

        self.resultado = None               # True (básico) o "IMP-k" (complejo).
        self.intentos = 0
        self.se_rindio = False
        self.t_solicitud = None             # Cuándo pidió la impresora.
        self.t_obtiene = None               # Cuándo la obtuvo.
        self.t_fin_impresion = None         # Cuándo terminó de imprimir.
        self.t_libera = None                # Cuándo terminó de devolverla.

    def run(self):
        self.barrera.wait()                 # Todos arrancan a la vez...
        if self.impresora_inicial is not None:
            # Ya estaba imprimiendo desde antes: solo termina y devuelve.
            self.resultado = self.impresora_inicial
            self.t_obtiene = time.perf_counter()
        else:
            if self.llegada:
                time.sleep(self.llegada)    # ...salvo que se pida llegada escalonada.
            if not self.pedir():
                return                      # Se rindió sin conseguir impresora.

        # 2) Imprimir.
        self.imprimir()

        # 3) Devolver la impresora para que la use el siguiente.
        self.recurso.liberar(self.nombre, self.resultado, self.bitacora)
        self.t_libera = time.perf_counter()

    def pedir(self):
        """1) Pedir una impresora. Devuelve True si la consiguió.

        Sin sincronización `asignar` no bloquea: si no hay, el hilo vuelve a
        intentarlo cada `reintento` segundos (espera activa). Con
        sincronización `asignar` bloquea dentro del recurso hasta que le toque,
        así que el bucle da una sola vuelta.
        """
        self.t_solicitud = time.perf_counter()
        limite = self.t_solicitud + self.tiempo_limite
        while True:
            self.intentos += 1
            resultado = self.recurso.asignar(self.nombre, self.bitacora, limite=limite)
            if resultado:
                self.resultado = resultado
                self.t_obtiene = time.perf_counter()
                return True
            if resultado is RENDIDO or time.perf_counter() >= limite:
                self.se_rindio = True       # Nunca consiguió impresora.
                return False
            time.sleep(self.reintento)

    def imprimir(self):
        t_inicio = time.perf_counter()
        time.sleep(self.paginas * self.tiempo_pagina)
        self.t_fin_impresion = time.perf_counter()
        # No toca el recurso compartido: antes y después son None.
        impresora = self.resultado if isinstance(self.resultado, str) else None
        registrar(self.bitacora, "imprimir", None, self.paginas, None, t_inicio,
                  {"paginas": self.paginas, "impresora": impresora})
