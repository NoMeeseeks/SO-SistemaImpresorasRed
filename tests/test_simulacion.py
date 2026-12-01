"""Pruebas de la validación del ciclo completo y de las versiones sincronizadas.

Ejecutar desde la raíz del proyecto:  python -m unittest discover -s tests -v

Los casos sintéticos construyen bitácoras a mano (tiempos en ms) para
comprobar que la validación detecta los fallos reales y, sobre todo, que
NUNCA acusa a la versión con candado de algo que no hizo.
"""

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src"))

import main  # noqa: E402
from simulacion import (VERSIONES, _choques, _maximo_simultaneo, leer_configuracion,  # noqa: E402
                        simular, validar)


def persona(nombre, orden, t_consulta, t_revisa, t_obtiene, t_libera,
            impresora=None, t_rendicion=None, t_solicitud=None):
    return {
        "nombre": nombre, "hilo": "Hilo-%d" % (orden or 0), "orden_llegada": orden,
        "impresora": impresora, "imprimio": t_libera is not None,
        "t_solicitud": t_consulta if t_solicitud is None else t_solicitud,
        "t_consulta": t_consulta, "t_revisa": t_revisa, "t_obtiene": t_obtiene,
        "t_libera": t_libera, "t_rendicion": t_rendicion,
    }


def evento(usuario, operacion, antes, resultado, despues, t_inicio, t_fin, detalle=None):
    exito = bool(resultado) if operacion in ("asignar", "esperar") else operacion != "reintentar"
    return {
        "usuario": usuario, "hilo": usuario, "operacion": operacion, "antes": antes,
        "resultado": resultado, "exito": exito, "despues": despues,
        "t_inicio": t_inicio, "t_fin": t_fin, "detalle": detalle or {},
    }


def tipos(problemas):
    return [p["tipo"] for p in problemas]


class ValidacionBasico(unittest.TestCase):

    def test_serie_con_mutex_es_correcta(self):
        personas = [persona("Ana", 1, 0, 0, 10, 40), persona("Luis", 2, 0.1, 40, 50, 80)]
        eventos = [
            evento("Ana", "asignar", 1, True, 0, 0, 10),
            evento("Luis", "esperar", 0, True, 1, 0.1, 40, {"posicion": 1}),
            evento("Ana", "liberar", 0, True, 1, 30, 40),
            evento("Luis", "asignar", 1, True, 0, 40, 50),
            evento("Luis", "liberar", 0, True, 1, 70, 80),
        ]
        correcto, problemas, resumen, choques = validar("basico", 1, 1, personas, 1, eventos)
        self.assertTrue(correcto, problemas)
        self.assertEqual(choques, [])
        self.assertTrue(resumen["orden_respetado"])

    def test_empate_exacto_no_cuenta_como_solape(self):
        # Con pausa 0, Ana devuelve en t=40 y Luis obtiene en t=40.
        personas = [persona("Ana", 1, 0, 0, 10, 40), persona("Luis", 2, 0.1, 40, 40, 60)]
        eventos = [
            evento("Ana", "asignar", 1, True, 0, 0, 10),
            evento("Ana", "liberar", 0, True, 1, 40, 40),
            evento("Luis", "asignar", 1, True, 0, 40, 40),
            evento("Luis", "liberar", 0, True, 1, 60, 60),
        ]
        correcto, problemas, _, choques = validar("basico", 1, 1, personas, 1, eventos)
        self.assertTrue(correcto, problemas)
        self.assertEqual(choques, [])

    def test_carrera_dos_personas_una_impresora(self):
        personas = [persona("Ana", 1, 0, 0, 10, 40), persona("Luis", 2, 0.1, 0.1, 10.1, 60)]
        eventos = [
            evento("Ana", "asignar", 1, True, 0, 0, 10),
            evento("Luis", "asignar", 1, True, 0, 0.1, 10.1),
            evento("Ana", "liberar", 0, True, 1, 30, 40),
            evento("Luis", "liberar", 1, True, 2, 50, 60),
        ]
        correcto, problemas, resumen, choques = validar("basico", 1, 2, personas, 1, eventos)
        self.assertFalse(correcto)
        self.assertEqual(tipos(problemas), ["carrera", "de_mas", "estado_final"])
        self.assertEqual(len(choques), 1)
        self.assertEqual(choques[0]["tipo"], "asignar/asignar")
        self.assertEqual(resumen["max_simultaneos"], 2)
        self.assertTrue(resumen["orden_respetado"])   # Entraron en la misma carrera.

    def test_carrera_que_se_compensa_sigue_siendo_carrera(self):
        # Dos impresoras, dos personas: las dos leen 2 y escriben 1; luego las
        # dos leen 1 y escriben 2. El contador vuelve a 2 por casualidad.
        personas = [persona("Ana", 1, 0, 0, 10, 40), persona("Luis", 2, 0.1, 0.1, 10.1, 40.1)]
        eventos = [
            evento("Ana", "asignar", 2, True, 1, 0, 10),
            evento("Luis", "asignar", 2, True, 1, 0.1, 10.1),
            evento("Ana", "liberar", 1, True, 2, 30, 40),
            evento("Luis", "liberar", 1, True, 2, 30.1, 40.1),
        ]
        correcto, problemas, resumen, choques = validar("basico", 2, 2, personas, 2, eventos)
        self.assertFalse(correcto)
        self.assertEqual(tipos(problemas), ["carrera"])
        self.assertEqual(len(choques), 2)
        self.assertTrue(resumen["estado_final_correcto"])

    def test_adelanto_sin_solape_viola_el_orden(self):
        # Luis llegó antes que María, pero María obtuvo la impresora mientras
        # Luis seguía preguntando (sin fila).
        personas = [persona("Ana", 1, 0, 0, 10, 35), persona("Luis", 2, 15, 90, 100, 130),
                    persona("María", 3, 30, 40, 50, 70)]
        eventos = [
            evento("Ana", "asignar", 1, True, 0, 0, 10),
            evento("Luis", "reintentar", 0, False, 0, 15, 85, {"intentos_fallidos": 9}),
            evento("Ana", "liberar", 0, True, 1, 25, 35),
            evento("María", "asignar", 1, True, 0, 40, 50),
            evento("María", "liberar", 0, True, 1, 60, 70),
            evento("Luis", "asignar", 1, True, 0, 90, 100),
            evento("Luis", "liberar", 0, True, 1, 120, 130),
        ]
        correcto, problemas, resumen, _ = validar("basico", 1, 1, personas, 1, eventos)
        self.assertFalse(correcto)
        self.assertEqual(tipos(problemas), ["orden"])
        self.assertIn("María", problemas[0]["texto"])
        self.assertFalse(resumen["orden_respetado"])

    def test_rendirse_antes_no_es_adelanto(self):
        # Con candado: Luis (2.º) se cansa y se va en t=37; María (3.ª) obtiene en t=50.
        personas = [persona("Ana", 1, 0, 0, 10, 40),
                    persona("Luis", 2, 0.1, None, None, None, t_rendicion=37),
                    persona("María", 3, 0.2, 40, 50, 80)]
        eventos = [
            evento("Ana", "asignar", 1, True, 0, 0, 10),
            evento("Luis", "esperar", 0, False, 0, 0.1, 37, {"posicion": 1, "rindio": True}),
            evento("María", "esperar", 0, True, 1, 0.2, 40, {"posicion": 2}),
            evento("Ana", "liberar", 0, True, 1, 30, 40),
            evento("María", "asignar", 1, True, 0, 40, 50),
            evento("María", "liberar", 0, True, 1, 70, 80),
        ]
        correcto, problemas, resumen, _ = validar("basico", 1, 1, personas, 1, eventos)
        self.assertFalse(correcto)
        self.assertEqual(tipos(problemas), ["sin_imprimir"])
        self.assertTrue(resumen["orden_respetado"])
        self.assertEqual(resumen["personas_sin_imprimir"], ["Luis"])

    def test_rendirse_despues_si_cuenta_como_adelanto(self):
        # Sin candado: Luis preguntaba hasta t=100 y María obtuvo en t=50.
        personas = [persona("Ana", 1, 0, 0, 10, 35),
                    persona("Luis", 2, 15, None, None, None, t_rendicion=100),
                    persona("María", 3, 30, 40, 50, 70)]
        eventos = [
            evento("Ana", "asignar", 1, True, 0, 0, 10),
            evento("Luis", "reintentar", 0, False, 0, 15, 100, {"intentos_fallidos": 12, "rindio": True}),
            evento("Ana", "liberar", 0, True, 1, 25, 35),
            evento("María", "asignar", 1, True, 0, 40, 50),
            evento("María", "liberar", 0, True, 1, 60, 70),
        ]
        _, problemas, _, _ = validar("basico", 1, 1, personas, 1, eventos)
        self.assertEqual(tipos(problemas), ["orden", "sin_imprimir"])

    def test_barrido_de_intervalos(self):
        maximo, quienes = _maximo_simultaneo([(0, 10, "A"), (10, 20, "B"), (5, 15, "C")])
        self.assertEqual(maximo, 2)
        self.assertEqual(sorted(quienes), ["A", "C"])


class ValidacionComplejo(unittest.TestCase):

    def test_doble_asignacion_de_la_misma_impresora(self):
        inicial = {"IMP-1": None}
        personas = [persona("Ana", 1, 0, 0, 10, 40, "IMP-1"),
                    persona("Luis", 2, 0.1, 0.1, 10.1, 60, "IMP-1")]
        eventos = [
            evento("Ana", "asignar", inicial, "IMP-1", {"IMP-1": "Ana"}, 0, 10),
            evento("Luis", "asignar", inicial, "IMP-1", {"IMP-1": "Luis"}, 0.1, 10.1),
            evento("Luis", "esperar_impresora", None, "IMP-1", None, 10.1, 30,
                   {"impresora": "IMP-1", "ocupada_por": ["Ana"]}),
            evento("Ana", "liberar", {"IMP-1": "Luis"}, "IMP-1", {"IMP-1": None}, 30, 40, {"impresora": "IMP-1"}),
            evento("Luis", "liberar", {"IMP-1": None}, "IMP-1", {"IMP-1": None}, 50, 60, {"impresora": "IMP-1"}),
        ]
        final = {"IMP-1": None}
        correcto, problemas, resumen, choques = validar("complejo", inicial, final, personas, 1, eventos)
        self.assertFalse(correcto)
        self.assertEqual(tipos(problemas), ["carrera", "de_mas", "liberacion", "liberacion"])
        self.assertIn("Luis tuvo que esperar frente a ella", problemas[1]["texto"])
        self.assertEqual(resumen["esperaron_impresora"], ["Luis"])
        self.assertEqual(resumen["impresoras_en_conflicto"], ["IMP-1"])
        self.assertEqual(sorted(resumen["en_conflicto"]), ["Ana", "Luis"])
        self.assertEqual(len(choques), 1)
        self.assertTrue(resumen["estado_final_correcto"])

    def test_operaciones_sobre_impresoras_distintas_no_chocan(self):
        a = evento("Ana", "liberar", {"IMP-2": "Ana", "IMP-3": None}, "IMP-2",
                   {"IMP-2": None, "IMP-3": None}, 30, 40, {"impresora": "IMP-2"})
        b = evento("Luis", "asignar", {"IMP-2": "Ana", "IMP-3": None}, "IMP-3",
                   {"IMP-2": "Ana", "IMP-3": "Luis"}, 35, 45)
        self.assertEqual(_choques("complejo", [a, b]), [])
        self.assertEqual(len(_choques("basico", [a, b])), 1)

    def test_impresora_que_queda_a_nombre_de_alguien(self):
        inicial = {"IMP-1": None, "IMP-2": None}
        final = {"IMP-1": None, "IMP-2": "Ana"}
        personas = [persona("Ana", 1, 0, 0, 10, 40, "IMP-2")]
        eventos = [
            evento("Ana", "asignar", inicial, "IMP-2", {"IMP-1": None, "IMP-2": "Ana"}, 0, 10),
            evento("Ana", "liberar", {"IMP-1": None, "IMP-2": "Ana"}, "IMP-2",
                   {"IMP-1": None, "IMP-2": "Ana"}, 30, 40, {"impresora": "IMP-2"}),
        ]
        _, problemas, resumen, _ = validar("complejo", inicial, final, personas, 1, eventos)
        self.assertEqual(tipos(problemas), ["estado_final"])
        self.assertFalse(resumen["estado_final_correcto"])


class VersionesSincronizadas(unittest.TestCase):
    """Prueba de humo con hilos reales: con candado nunca debe haber problemas."""

    def test_con_mutex_siempre_correcto(self):
        for usuarios, libres in [(2, 1), (3, 1), (4, 2), (6, 3)]:
            for llegada in (0, 15):
                datos = simular({"versiones": ["basico_mutex", "complejo_mutex"],
                                 "usuarios": usuarios, "impresoras_libres": libres,
                                 "repeticiones": 3, "llegada_ms": llegada})
                for r in datos["resultados"]:
                    self.assertEqual(r["estadistica"]["inconsistentes"], 0,
                                     (r["clave"], usuarios, libres, llegada, r["problemas"]))
                    self.assertEqual(r["resumen"]["imprimieron"], r["resumen"]["total"])
                    self.assertTrue(r["resumen"]["estado_final_correcto"])
                    self.assertEqual(r["resumen"]["esperaron_impresora"], [])

    def test_sin_mutex_detecta_la_carrera(self):
        datos = simular({"versiones": ["basico_sin", "complejo_sin"], "usuarios": 2,
                         "impresoras_libres": 1, "repeticiones": 5, "pausa_ms": 20})
        for r in datos["resultados"]:
            self.assertGreater(r["estadistica"]["con_carrera"], 0, r["clave"])
            self.assertGreater(r["estadistica"]["con_asignadas_de_mas"], 0, r["clave"])

    def test_todas_las_versiones_tienen_la_misma_interfaz(self):
        for clave in VERSIONES:
            datos = simular({"versiones": [clave], "usuarios": 2, "impresoras_libres": 1,
                             "repeticiones": 1, "pausa_ms": 0})
            r = datos["resultados"][0]
            operaciones = {e["operacion"] for e in r["eventos"]}
            self.assertIn("asignar", operaciones)
            self.assertIn("liberar", operaciones)
            self.assertIn("imprimir", operaciones)

    def test_con_mutex_atiende_en_orden_de_solicitud(self):
        # Con llegadas escalonadas, la fila de turnos atiende exactamente en
        # el orden en que cada persona pidió, aunque el mutex no sea FIFO.
        for clave in ("basico_mutex", "complejo_mutex"):
            for _ in range(3):
                r = simular({"versiones": [clave], "usuarios": 8, "impresoras_libres": 1,
                             "repeticiones": 1, "llegada_ms": 3, "tiempo_pagina_ms": 5})["resultados"][0]
                personas = sorted(r["personas"], key=lambda p: p["t_solicitud"])
                obtienen = [p["t_obtiene"] for p in personas]
                self.assertEqual(obtienen, sorted(obtienen), (clave, [p["nombre"] for p in personas]))
                self.assertEqual([p["orden_llegada"] for p in personas], list(range(1, 9)))

    def test_lista_con_nombres_empieza_vacia(self):
        # Todas las impresoras empiezan libres y al final vuelven a estarlo:
        # la lista tiene exactamente las impresoras configuradas.
        for libres in (1, 3):
            r = simular({"versiones": ["complejo_mutex"], "usuarios": 2, "impresoras_libres": libres,
                         "repeticiones": 1})["resultados"][0]
            esperado = {"IMP-%d" % (i + 1): None for i in range(libres)}
            self.assertEqual(r["estado_inicial"], esperado)
            self.assertEqual(r["estado_final"], esperado)
            self.assertEqual(r["resumen"]["total"], 2)
            self.assertEqual(r["resumen"]["imprimieron"], 2)

    def test_la_impresora_imprime_un_documento_a_la_vez(self):
        # Ni sin candado dos personas imprimen a la vez en la misma impresora:
        # la segunda espera frente a ella.
        for clave in VERSIONES:
            r = simular({"versiones": [clave], "usuarios": 4, "impresoras_libres": 1,
                         "repeticiones": 1, "pausa_ms": 20})["resultados"][0]
            impresiones = [(e["t_inicio"], e["t_fin"], e["usuario"])
                           for e in r["eventos"] if e["operacion"] == "imprimir"]
            self.assertEqual(len(impresiones), 4, clave)
            self.assertEqual(_maximo_simultaneo(impresiones)[0], 1, (clave, impresiones))

    def test_sin_candado_el_contador_cree_tener_impresoras_que_no_hay(self):
        # 3 personas, 1 impresora: las 3 se la quedan, dos esperan frente a
        # ella y al devolverla el contador termina por encima de 1.
        r = simular({"versiones": ["basico_sin"], "usuarios": 3, "impresoras_libres": 1,
                     "repeticiones": 1, "pausa_ms": 20, "llegada_ms": 0})["resultados"][0]
        self.assertGreater(r["estado_final"], 1)
        self.assertTrue(r["resumen"]["asignadas_de_mas"])
        self.assertTrue(r["resumen"]["esperaron_impresora"])
        self.assertIn("cree tener", " ".join(p["texto"] for p in r["problemas"]))

    def test_consola_muestra_reintentos_y_filas(self):
        import io
        from contextlib import redirect_stdout
        r = simular({"versiones": ["basico_sin", "basico_mutex"], "usuarios": 3,
                     "impresoras_libres": 1, "repeticiones": 1, "llegada_ms": 15})["resultados"]
        salida = io.StringIO()
        with redirect_stdout(salida):
            for resultado in r:
                main.mostrar(resultado)
        texto = salida.getvalue()
        self.assertIn("[sin éxito]", texto)
        self.assertIn("[en la fila, puesto 1]", texto)
        self.assertIn("1 repetición", texto)


class Configuracion(unittest.TestCase):

    def test_rechaza_valores_malformados(self):
        for config in ({"versiones": 5}, {"versiones": [1]}, {"versiones": "basico_sin"},
                       {"usuarios": True}, {"usuarios": 2.5}, {"usuarios": float("inf")},
                       {"usuarios": "dos"}, {"impresoras_libres": 0}, [1], "hola"):
            with self.assertRaises(ValueError, msg=repr(config)):
                leer_configuracion(config)

    def test_acepta_decimales_enteros_y_quita_duplicados(self):
        cfg = leer_configuracion({"usuarios": 3.0, "versiones": ["basico_sin", "basico_sin"]})
        self.assertEqual(cfg["usuarios"], 3)
        self.assertEqual(cfg["versiones"], ["basico_sin"])

    def test_mensaje_de_tope_con_plural(self):
        with self.assertRaises(ValueError) as ctx:
            leer_configuracion({"usuarios": 20, "impresoras_libres": 1, "repeticiones": 200})
        self.assertRegex(str(ctx.exception), r"cabe 1 repetición|caben \d+ repeticiones|ni siquiera cabe")


if __name__ == "__main__":
    unittest.main()
