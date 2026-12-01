import threading
import time

from bitacora import registrar
from sincronizacion import RENDIDO


class Usuario(threading.Thread):
    """Hilo que completa el ciclo: pedir, esperar, imprimir y devolver la impresora."""

    def __init__(self, nombre, recurso, fisicas, barrera, bitacora=None, nombre_hilo=None,
                 paginas=1, tiempo_pagina=0.02, reintento=0.005, llegada=0.0,
                 tiempo_limite=10.0):
        super().__init__(name=nombre_hilo)
        self.nombre = nombre
        self.recurso = recurso              # Información compartida del programa (int o dict).
        self.fisicas = fisicas              # Las impresoras de verdad: imprimen un documento a la vez.
        self.barrera = barrera
        self.bitacora = bitacora
        self.paginas = paginas              # Cuánto imprime (duración = páginas * tiempo_pagina).
        self.tiempo_pagina = tiempo_pagina
        self.reintento = reintento          # Espera entre intentos cuando el recurso no bloquea.
        self.llegada = llegada              # Retraso tras la barrera (llegada escalonada).
        self.tiempo_limite = tiempo_limite  # Tope de espera antes de rendirse.

        self.resultado = None               # True (básico) o "IMP-k" (complejo).
        self.intentos = 0
        self.se_rindio = False
        self.t_solicitud = None             # Cuándo pidió la impresora.
        self.t_obtiene = None               # Cuándo la obtuvo.
        self.impresora_fisica = None        # En qué impresora imprimió de verdad.
        self.t_empieza_impresion = None     # Cuándo empezó a imprimir (tras esperar frente a ella).
        self.t_fin_impresion = None         # Cuándo terminó de imprimir.
        self.t_libera = None                # Cuándo terminó de devolverla.

    def run(self):
        self.barrera.wait()                 # Todos arrancan a la vez...
        if self.llegada:
            time.sleep(self.llegada)        # ...salvo que se pida llegada escalonada.
        if not self.pedir():
            return                          # Se rindió sin conseguir impresora.

        # 2) Ir a la impresora e imprimir. Si el programa se la entregó a otra
        #    persona también, la impresora está ocupada: espera frente a ella.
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
        # Ninguno de estos pasos toca el recurso compartido: antes y después son None.
        asignada = self.resultado if isinstance(self.resultado, str) else None
        t_llega = time.perf_counter()
        impresora, ocupada_por = self.fisicas.ocupar(self.nombre, asignada)
        if ocupada_por:
            registrar(self.bitacora, "esperar_impresora", None, impresora, None, t_llega,
                      {"impresora": impresora, "ocupada_por": ocupada_por})
        self.impresora_fisica = impresora
        t_inicio = self.t_empieza_impresion = time.perf_counter()
        time.sleep(self.paginas * self.tiempo_pagina)
        self.t_fin_impresion = time.perf_counter()
        self.fisicas.soltar(impresora)
        registrar(self.bitacora, "imprimir", None, self.paginas, None, t_inicio,
                  {"paginas": self.paginas, "impresora": impresora})
