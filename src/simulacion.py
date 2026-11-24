"""Ejecuta las cuatro versiones de la solución concurrente y devuelve los
resultados como diccionarios listos para mostrarse en la interfaz web.

Cada ejecución lanza N hilos Usuario que, sincronizados por una barrera,
intentan obtener una impresora al mismo tiempo. Cada hilo registra en una
bitácora: su identificación, la operación, el estado del recurso antes,
el resultado y el estado después. Al final se valida si el estado del
recurso compartido es consistente.
"""

import threading
import time

from recurso_basico import ContadorImpresoras, ContadorImpresorasSincronizado
from recurso_complejo import RegistroImpresoras, RegistroImpresorasSincronizado
from usuario import Usuario

NOMBRES = ["Ana", "Luis", "María", "Carlos", "Sofía", "Jorge", "Lucía",
           "Diego", "Elena", "Mateo", "Valeria", "Andrés", "Camila",
           "Pablo", "Daniela", "Tomás", "Paula", "Héctor", "Julia", "Iván"]

USUARIO_PREVIO = "Pedro"   # Ya tiene IMP-1 en el recurso complejo.

VERSIONES = {
    "basico_sin": {
        "titulo": "Tipo básico SIN sincronización",
        "tipo": "basico", "mutex": False, "clase": ContadorImpresoras,
    },
    "basico_mutex": {
        "titulo": "Tipo básico CON mutex",
        "tipo": "basico", "mutex": True, "clase": ContadorImpresorasSincronizado,
    },
    "complejo_sin": {
        "titulo": "Tipo complejo SIN sincronización",
        "tipo": "complejo", "mutex": False, "clase": RegistroImpresoras,
    },
    "complejo_mutex": {
        "titulo": "Tipo complejo CON mutex",
        "tipo": "complejo", "mutex": True, "clase": RegistroImpresorasSincronizado,
    },
}

LIMITES = {
    "usuarios": (2, 20),
    "impresoras_libres": (0, 10),
    "pausa_ms": (0, 100),
    "repeticiones": (1, 200),
}
TIEMPO_MAXIMO_S = 30


def crear_recurso(clave, impresoras_libres, pausa):
    version = VERSIONES[clave]
    if version["tipo"] == "basico":
        return version["clase"](impresoras_libres, pausa)
    impresoras = {"IMP-1": USUARIO_PREVIO}
    for i in range(impresoras_libres):
        impresoras["IMP-%d" % (i + 2)] = None
    return version["clase"](impresoras, pausa)


def _texto_resultado(tipo, resultado):
    if tipo == "basico":
        return "Obtuvo una impresora" if resultado else "Sin impresora (debe esperar)"
    return "Obtuvo %s" % resultado if resultado else "Sin impresora (debe esperar)"


def validar(tipo, estado_inicial, estado_final, usuarios, impresoras_libres):
    """Devuelve (correcto, obtenidos, esperado, problemas)."""
    ganadores = [u for u in usuarios if u.resultado]
    obtenidos = len(ganadores)
    esperado = min(len(usuarios), impresoras_libres)
    problemas = []

    if obtenidos != esperado:
        problemas.append(
            "%d personas recibieron impresora, pero solo había %d libre(s)."
            % (obtenidos, impresoras_libres)
            if obtenidos > esperado else
            "Solo %d personas recibieron impresora; se esperaban %d."
            % (obtenidos, esperado))

    if tipo == "basico":
        restadas = estado_inicial - estado_final
        if restadas != obtenidos:
            problemas.append(
                "El contador terminó en %d: hubo %d asignaciones pero solo se "
                "restaron %d (actualización perdida)."
                % (estado_final, obtenidos, restadas))
    else:
        por_impresora = {}
        for u in ganadores:
            por_impresora.setdefault(u.resultado, []).append(u.nombre)
        for imp, nombres in por_impresora.items():
            if len(nombres) > 1:
                problemas.append("%s fue entregada a %d personas a la vez: %s."
                                 % (imp, len(nombres), ", ".join(nombres)))
        for u in ganadores:
            dueno = estado_final.get(u.resultado)
            if dueno != u.nombre:
                problemas.append(
                    "%s cree tener %s, pero el registro dice que es de %s."
                    % (u.nombre, u.resultado, dueno))

    return len(problemas) == 0, obtenidos, esperado, problemas


def ejecutar_una_vez(clave, usuarios, impresoras_libres, pausa):
    version = VERSIONES[clave]
    recurso = crear_recurso(clave, impresoras_libres, pausa)
    estado_inicial = recurso.estado()

    bitacora = []
    barrera = threading.Barrier(usuarios)
    hilos = []
    for i in range(usuarios):
        nombre = NOMBRES[i] if i < len(NOMBRES) else "Usuario-%d" % (i + 1)
        hilos.append(Usuario(nombre, recurso, barrera, bitacora,
                             nombre_hilo="Hilo-%d" % (i + 1)))

    t0 = time.perf_counter()
    for h in hilos:
        h.start()
    for h in hilos:
        h.join()

    estado_final = recurso.estado()
    correcto, obtenidos, esperado, problemas = validar(
        version["tipo"], estado_inicial, estado_final, hilos, impresoras_libres)

    por_hilo = {h.name: h for h in hilos}

    def ms(t):
        return round((t - t0) * 1000, 3)

    eventos = []
    for e in sorted(bitacora, key=lambda e: e["t_inicio"]):
        h = por_hilo[e["hilo"]]
        eventos.append({
            "hilo": e["hilo"],
            "id_hilo": h.ident,
            "usuario": h.nombre,
            "operacion": e["operacion"],
            "antes": e["antes"],
            "resultado": e["resultado"],
            "resultado_texto": _texto_resultado(version["tipo"], e["resultado"]),
            "despues": e["despues"],
            "t_solicitud": ms(h.t_solicitud),
            "t_inicio": ms(e["t_inicio"]),
            "t_fin": ms(e["t_fin"]),
            "espera_ms": round((e["t_inicio"] - h.t_solicitud) * 1000, 3),
        })

    return {
        "clave": clave,
        "titulo": version["titulo"],
        "tipo": version["tipo"],
        "mutex": version["mutex"],
        "estado_inicial": estado_inicial,
        "estado_final": estado_final,
        "eventos": eventos,
        "obtenidos": obtenidos,
        "esperado": esperado,
        "correcto": correcto,
        "problemas": problemas,
        "duracion_ms": ms(time.perf_counter()),
    }


def _entero(config, campo, defecto):
    minimo, maximo = LIMITES[campo]
    try:
        valor = int(config.get(campo, defecto))
    except (TypeError, ValueError):
        raise ValueError("'%s' debe ser un número entero." % campo)
    if not minimo <= valor <= maximo:
        raise ValueError("'%s' debe estar entre %d y %d." % (campo, minimo, maximo))
    return valor


def leer_configuracion(config):
    versiones = config.get("versiones") or list(VERSIONES)
    desconocidas = [v for v in versiones if v not in VERSIONES]
    if desconocidas:
        raise ValueError("Versiones desconocidas: %s" % ", ".join(desconocidas))

    cfg = {
        "versiones": versiones,
        "usuarios": _entero(config, "usuarios", 2),
        "impresoras_libres": _entero(config, "impresoras_libres", 1),
        "pausa_ms": _entero(config, "pausa_ms", 10),
        "repeticiones": _entero(config, "repeticiones", 1),
    }

    # Con mutex, los hilos entran uno por uno: cada repetición tarda
    # aproximadamente usuarios * pausa. Se limita el tiempo total.
    pausa = cfg["pausa_ms"] / 1000
    estimado = sum(
        cfg["repeticiones"] * (cfg["usuarios"] if VERSIONES[v]["mutex"] else 1) * pausa
        for v in versiones)
    if estimado > TIEMPO_MAXIMO_S:
        raise ValueError(
            "La configuración tardaría unos %d s; reduce repeticiones, usuarios "
            "o pausa (máximo %d s)." % (estimado, TIEMPO_MAXIMO_S))
    return cfg


def simular(config):
    """Punto de entrada usado por la interfaz web."""
    cfg = leer_configuracion(config)
    pausa = cfg["pausa_ms"] / 1000
    resultados = []
    for clave in cfg["versiones"]:
        detalle = ejecutar_una_vez(clave, cfg["usuarios"],
                                   cfg["impresoras_libres"], pausa)
        correctas = 1 if detalle["correcto"] else 0
        for _ in range(cfg["repeticiones"] - 1):
            if ejecutar_una_vez(clave, cfg["usuarios"],
                                cfg["impresoras_libres"], pausa)["correcto"]:
                correctas += 1
        detalle["estadistica"] = {
            "repeticiones": cfg["repeticiones"],
            "correctas": correctas,
            "inconsistentes": cfg["repeticiones"] - correctas,
        }
        resultados.append(detalle)
    return {"configuracion": cfg, "resultados": resultados}
