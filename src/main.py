import threading

from recurso_basico import ContadorImpresoras, ContadorImpresorasSincronizado
from recurso_complejo import RegistroImpresoras, RegistroImpresorasSincronizado
from usuario import Usuario


def probar(titulo, recurso):
    print(f"\n=== {titulo} ===")

    barrera = threading.Barrier(2)
    usuarios = [Usuario("Ana", recurso, barrera), Usuario("Luis", recurso, barrera)]

    for u in usuarios:
        u.start()
    for u in usuarios:
        u.join()

    for u in usuarios:
        if u.resultado is True:
            print(f"  {u.nombre} obtuvo una impresora")
        elif u.resultado:
            print(f"  {u.nombre} obtuvo {u.resultado}")
        else:
            print(f"  {u.nombre} no obtuvo impresora (debe esperar)")

    if isinstance(recurso, ContadorImpresoras):
        print(f"  Impresoras libres al final: {recurso.impresoras_libres}")
    else:
        print(f"  Estado final: {recurso.impresoras}")

    cuantos = sum(1 for u in usuarios if u.resultado)
    print(f"  Usuarios con impresora: {cuantos} (esperado: 1)")
    print(f"  Resultado: {'CORRECTO' if cuantos == 1 else 'INCONSISTENTE'}")


if __name__ == "__main__":
    print("1 impresora libre, 2 usuarios al mismo tiempo")

    probar("Tipo básico SIN sincronización", ContadorImpresoras(1))
    probar("Tipo básico CON mutex", ContadorImpresorasSincronizado(1))

    probar("Tipo complejo SIN sincronización",
           RegistroImpresoras({"IMP-1": "Pedro", "IMP-2": None}))
    probar("Tipo complejo CON mutex",
           RegistroImpresorasSincronizado({"IMP-1": "Pedro", "IMP-2": None}))
