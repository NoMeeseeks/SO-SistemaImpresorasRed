"""Versión por consola: ejecuta las cuatro versiones con el escenario del
proyecto y muestra, por hilo, la bitácora del ciclo completo (pedir, esperar,
imprimir, devolver) y la validación del estado final.

Uso: python src/main.py [personas] [impresoras_libres] [repeticiones]
"""

import sys

from simulacion import _plural, simular


def texto_estado(tipo, estado):
    if estado is None:
        return "—"
    if tipo == "basico":
        return "libres=%d" % estado
    return "{" + ", ".join("%s: %s" % (imp, usr or "libre") for imp, usr in estado.items()) + "}"


def texto_operacion(tipo, e):
    """Método real que el hilo pidió al recurso y, entre corchetes, la fase."""
    op, d = e["operacion"], e["detalle"]
    if op == "asignar":
        return 'asignar("%s")' % e["usuario"]
    if op == "reintentar":
        return 'asignar("%s") x%d [sin éxito]' % (e["usuario"], d["intentos_fallidos"])
    if op == "esperar":
        return 'asignar("%s") [en la fila, puesto %d]' % (e["usuario"], d["posicion"])
    if op == "esperar_impresora":
        return "ir a %s [espera frente a la impresora ocupada]" % d["impresora"]
    if op == "imprimir":
        return "imprimir(%d pág.) [no toca el recurso]" % e["resultado"]
    if tipo == "basico":
        return 'liberar("%s")' % e["usuario"]
    return 'liberar("%s", "%s")' % (e["usuario"], d["impresora"])


def mostrar(r):
    print("\n=== %s ===" % r["titulo"])
    print("  Estado inicial: %s" % texto_estado(r["tipo"], r["estado_inicial"]))
    filas = [(e["t_inicio"], e["hilo"], e["usuario"], texto_operacion(r["tipo"], e),
              texto_estado(r["tipo"], e["antes"]), e["resultado_texto"],
              texto_estado(r["tipo"], e["despues"])) for e in r["eventos"]]
    cabecera = ("t (ms)", "hilo", "persona", "operación", "antes", "resultado", "después")
    anchos = [max(len(str(fila[i])) for fila in filas + [cabecera]) for i in range(7)]
    formato = "  %%%ds  %%-%ds %%-%ds %%-%ds %%-%ds %%-%ds %%s" % tuple(anchos[:6])
    print(formato % cabecera)
    for fila in filas:
        print(formato % (("%.2f" % fila[0],) + fila[1:]))
    print("  Estado final:   %s" % texto_estado(r["tipo"], r["estado_final"]))
    res = r["resumen"]
    if r["tipo"] == "basico":
        reales = r["estado_inicial"]
        print("  Impresoras reales: %d; el programa cree que hay libres: %d%s"
              % (reales, r["estado_final"], "" if r["estado_final"] == reales else "  <-- NO CUADRA"))
    if res["esperaron_impresora"]:
        print("  Esperaron frente a una impresora ocupada: %s" % ", ".join(res["esperaron_impresora"]))
    print("  Imprimieron %d de %d; máximo de impresoras entregadas a la vez: %d; orden de llegada %s; estado final %s"
          % (res["imprimieron"], res["total"], res["max_simultaneos"],
             "respetado" if res["orden_respetado"] else "NO respetado",
             "correcto" if res["estado_final_correcto"] else "INCORRECTO"))
    for problema in r["problemas"]:
        print("  - " + problema["texto"])
    est = r["estadistica"]
    print("  Resultado: %s (%d de %s %s mal)"
          % ("CORRECTO" if r["correcto"] else "INCONSISTENTE", est["inconsistentes"],
             _plural(est["repeticiones"], "repetición", "repeticiones"),
             "salió" if est["repeticiones"] == 1 else "salieron"))


if __name__ == "__main__":
    argumentos = [int(a) for a in sys.argv[1:4]]
    config = {
        "usuarios": argumentos[0] if len(argumentos) > 0 else 2,
        "impresoras_libres": argumentos[1] if len(argumentos) > 1 else 1,
        "repeticiones": argumentos[2] if len(argumentos) > 2 else 5,
    }
    print("%s (todas libres al empezar), %d personas que piden a la vez, %s"
          % (_plural(config["impresoras_libres"], "impresora", "impresoras"),
             config["usuarios"], _plural(config["repeticiones"], "repetición", "repeticiones")))
    datos = simular(config)
    for resultado in datos["resultados"]:
        mostrar(resultado)
