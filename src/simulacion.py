"""Ejecuta las cuatro versiones de la solución concurrente y devuelve los
resultados como diccionarios listos para mostrarse en la interfaz web.

Cada ejecución lanza N hilos Usuario que completan el ciclo de vida de una
impresión: pedir una impresora, esperar si no hay, imprimir y devolverla.
Cada hilo registra en una bitácora su identificación, la operación, el
estado del recurso antes, el resultado y el estado después. Al final se
valida que el programa nunca entregara más impresoras de las que hay (ni la
misma impresora a dos personas), que se respetara el orden de llegada y que
al final el recurso volviera a decir que todas las impresoras están libres.

Las impresoras de verdad (impresoras_fisicas.py) imprimen un documento a la
vez: si el programa se equivoca y entrega la misma impresora a varias
personas, la segunda espera frente a ella; los documentos nunca se mezclan.
"""

import math
import threading
import time

from recurso_basico import ContadorImpresoras, ContadorImpresorasSincronizado
from impresoras_fisicas import ImpresorasFisicas
from recurso_complejo import RegistroImpresoras, RegistroImpresorasSincronizado
from usuario import Usuario

NOMBRES = ["Ana", "Luis", "María", "Carlos", "Sofía", "Jorge", "Lucía",
           "Diego", "Elena", "Mateo", "Valeria", "Andrés", "Camila",
           "Pablo", "Daniela", "Tomás", "Paula", "Héctor", "Julia", "Iván"]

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
    "impresoras_libres": (1, 10),
    "pausa_ms": (0, 100),
    "repeticiones": (1, 200),
    "tiempo_pagina_ms": (1, 200),
    "reintento_ms": (1, 100),
    "llegada_ms": (0, 100),
}
VALORES_POR_DEFECTO = {
    "usuarios": 2, "impresoras_libres": 1, "pausa_ms": 10, "repeticiones": 1,
    "tiempo_pagina_ms": 20, "reintento_ms": 5, "llegada_ms": 5,
}
TIEMPO_MAXIMO_S = 30
SOBRECARGA_SLEEP_S = 0.003   # time.sleep suele despertar unos ms tarde.

# Orden en que se muestran los motivos de fallo (del más grave al menos).
ORDEN_MOTIVOS = ["carrera", "de_mas", "estado_final", "liberacion", "orden", "sin_imprimir"]


def paginas_de(indice):
    """Páginas que imprime la persona i-ésima: 1, 2, 3, 1, 2, 3, ..."""
    return 1 + indice % 3


def _lista(nombres):
    nombres = list(nombres)
    if len(nombres) <= 1:
        return "".join(nombres)
    return ", ".join(nombres[:-1]) + " y " + nombres[-1]


def _plural(n, singular, plural):
    return "%d %s" % (n, singular if n == 1 else plural)


def nombres_impresoras(cantidad):
    return ["IMP-%d" % (i + 1) for i in range(cantidad)]


def crear_recurso(clave, impresoras, pausa):
    """Al empezar todas las impresoras están libres: contador = P o lista vacía de nombres."""
    version = VERSIONES[clave]
    if version["tipo"] == "basico":
        return version["clase"](impresoras, pausa)
    return version["clase"]({nombre: None for nombre in nombres_impresoras(impresoras)}, pausa)


def _exito(e):
    op, r = e["operacion"], e["resultado"]
    if op in ("asignar", "esperar"):
        return bool(r)
    return op != "reintentar"


def _texto_resultado(tipo, e):
    op, r, d = e["operacion"], e["resultado"], e["detalle"]
    if op == "asignar":
        if not r:
            return "No había impresora libre"
        texto = "Obtuvo una impresora" if tipo == "basico" else "Obtuvo %s" % r
        intento = d.get("numero_intento", 1)
        return texto + (" (intento %d)" % intento if intento > 1 else "")
    if op == "reintentar":
        texto = "Preguntó %s sin encontrar impresora libre" % _plural(d["intentos_fallidos"], "vez", "veces")
        return texto + (" y se rindió" if d.get("rindio") else "")
    if op == "esperar":
        if not r:
            return "Se rindió tras esperar %.1f s en la fila" % d.get("espera_s", 0)
        return "Esperó en la fila (puesto %d) y le tocó el turno" % d["posicion"]
    if op == "esperar_impresora":
        return "Esperó %d ms frente a %s: estaba imprimiendo lo de %s" % (
            round(e["t_fin"] - e["t_inicio"]), r, _lista(d["ocupada_por"]))
    if op == "imprimir":
        return "Imprimió %s (%d ms)" % (_plural(r, "página", "páginas"), round(e["t_fin"] - e["t_inicio"]))
    if op == "liberar":
        return "Devolvió la impresora" if tipo == "basico" else "Devolvió %s" % r
    return str(r)


def _colapsar_reintentos(eventos, rendidos):
    """Junta los intentos fallidos de cada hilo en un solo evento 'reintentar'.

    Solo ocurren sin sincronización (espera activa). El evento conserva el
    t_inicio del primer intento, el t_fin del último, cuenta los intentos y
    guarda los distintos estados que el hilo fue viendo. El 'asignar' exitoso
    que sigue anota en qué intento lo consiguió.
    """
    salida = []
    pendientes = {}
    for e in eventos:
        if e["operacion"] == "asignar" and not e["resultado"]:
            grupo = pendientes.get(e["hilo"])
            if grupo is None:
                grupo = dict(e, operacion="reintentar",
                             detalle={"intentos_fallidos": 0, "estados_vistos": [],
                                      "rindio": e["hilo"] in rendidos})
                pendientes[e["hilo"]] = grupo
                salida.append(grupo)
            grupo["detalle"]["intentos_fallidos"] += 1
            if e["antes"] not in grupo["detalle"]["estados_vistos"]:
                grupo["detalle"]["estados_vistos"].append(e["antes"])
            grupo["despues"] = e["despues"]
            grupo["t_fin"] = e["t_fin"]
            continue
        if e["operacion"] == "asignar":
            previos = pendientes.pop(e["hilo"], None)
            numero = previos["detalle"]["intentos_fallidos"] + 1 if previos else 1
            e = dict(e, detalle=dict(e["detalle"], numero_intento=numero))
        salida.append(e)
    return salida


def _maximo_simultaneo(intervalos):
    """intervalos: lista de (inicio, fin, nombre). Devuelve (máximo, nombres en ese momento).

    Dos intervalos que solo se tocan (fin == inicio) no cuentan como simultáneos.
    """
    puntos = []
    for inicio, fin, nombre in intervalos:
        puntos.append((inicio, 1, nombre))
        puntos.append((fin, -1, nombre))
    puntos.sort(key=lambda p: (p[0], p[1]))
    activos, maximo, en_maximo = [], 0, []
    for _, delta, nombre in puntos:
        if delta == 1:
            activos.append(nombre)
        else:
            activos.remove(nombre)
        if len(activos) > maximo:
            maximo, en_maximo = len(activos), list(activos)
    return maximo, en_maximo


def _impresora_de(e):
    return e["resultado"] if e["operacion"] == "asignar" else e["detalle"].get("impresora")


def _choques(tipo, eventos):
    """Pares de operaciones que MODIFICAN el recurso con ventanas [t_inicio, t_fin] solapadas.

    En el básico cualquier solape es una actualización perdida. En el
    complejo solo cuenta si las dos operaciones tocan la misma impresora.
    """
    modificadoras = [(i, e) for i, e in enumerate(eventos)
                     if e["operacion"] in ("asignar", "liberar") and e["exito"]]
    choques = []
    for k, (ia, a) in enumerate(modificadoras):
        for ib, b in modificadoras[k + 1:]:
            if b["t_inicio"] >= a["t_fin"]:
                break                       # Están ordenadas por t_inicio.
            if tipo == "complejo" and _impresora_de(a) != _impresora_de(b):
                continue
            choques.append({
                "primero": ia, "segundo": ib,
                "tipo": a["operacion"] + "/" + b["operacion"],
                "impresora": _impresora_de(a) if tipo == "complejo" else None,
            })
    return choques


def validar(tipo, estado_inicial, estado_final, personas, impresoras_libres, eventos,
            tiempo_limite_s=None):
    """Devuelve (correcto, problemas, resumen, choques). Cada problema es {"tipo", "texto"}."""
    problemas = []
    total = len(personas)
    sin_imprimir = [p["nombre"] for p in personas if not p["imprimio"]]
    esperaron = [e["usuario"] for e in eventos if e["operacion"] == "esperar_impresora"]

    def frase_espera(quienes):
        quienes = [q for q in esperaron if q in quienes]
        if not quienes:
            return ""
        return (": como la impresora imprime un documento a la vez, %s %s que esperar frente a ella"
                % (_lista(quienes), "tuvo" if len(quienes) == 1 else "tuvieron"))

    # Condición de carrera: dos hilos en la sección crítica a la vez.
    choques = _choques(tipo, eventos)
    if choques:
        problemas.append({"tipo": "carrera", "texto":
            "Hubo %s en que dos personas revisaron y cambiaron la información a la vez "
            "(condición de carrera)." % _plural(len(choques), "momento", "momentos")})

    # El programa nunca debe entregar más impresoras de las que hay (básico)
    # ni la misma impresora a dos personas (complejo). Intervalo en que la
    # persona tiene la impresora según el programa: [obtuvo, devolvió].
    def intervalo(p):
        fin = p["t_libera"] if p["t_libera"] is not None else float("inf")
        return (p["t_obtiene"], fin, p["nombre"])

    con_impresora = [p for p in personas if p["t_obtiene"] is not None]
    en_conflicto, impresoras_en_conflicto = [], []
    if tipo == "basico":
        maximo, quienes = _maximo_simultaneo([intervalo(p) for p in con_impresora])
        if maximo > impresoras_libres:
            en_conflicto = quienes
            cuantas = "una sola impresora" if impresoras_libres == 1 else "solo %d impresoras" % impresoras_libres
            problemas.append({"tipo": "de_mas", "texto":
                "El programa entregó impresora a %d personas a la vez (%s) y hay %s%s."
                % (maximo, _lista(quienes), cuantas, frase_espera(quienes))})
    else:
        por_impresora = {}
        for p in con_impresora:
            por_impresora.setdefault(p["impresora"], []).append(intervalo(p))
        maximo = 0
        for imp in sorted(por_impresora):
            cuantos, quienes = _maximo_simultaneo(por_impresora[imp])
            maximo = max(maximo, cuantos)
            if cuantos > 1:
                en_conflicto.extend(q for q in quienes if q not in en_conflicto)
                impresoras_en_conflicto.append(imp)
                problemas.append({"tipo": "de_mas", "texto":
                    "El programa entregó %s a %s a la vez%s." % (imp, _lista(quienes), frase_espera(quienes))})

    # El recurso debe volver a su estado inicial (básico) o quedar todo libre (complejo).
    if tipo == "basico":
        diferencia = estado_final - estado_inicial
        estado_final_correcto = diferencia == 0
        if diferencia != 0:
            problemas.append({"tipo": "estado_final", "texto":
                "El contador terminó en %d y debía volver a %d: cuando dos personas lo cambian a la vez "
                "solo cuenta una de las dos (se pierden restas o sumas), así que el programa cree tener "
                "%s y en realidad hay %s."
                % (estado_final, estado_inicial, _plural(estado_final, "impresora libre", "impresoras libres"),
                   _plural(estado_inicial, "impresora", "impresoras"))})
    else:
        estado_final_correcto = all(v is None for v in estado_final.values())
        for imp in estado_inicial:
            final = estado_final.get(imp)
            if final is not None:
                problemas.append({"tipo": "estado_final", "texto":
                    "%s quedó a nombre de %s aunque ya terminó de imprimir; debería estar libre." % (imp, final)})

    # Nadie debe devolver una impresora que el registro no le atribuye (complejo).
    if tipo == "complejo":
        for e in eventos:
            if e["operacion"] != "liberar":
                continue
            imp = e["detalle"]["impresora"]
            dueno = e["antes"].get(imp)
            if dueno != e["usuario"]:
                problemas.append({"tipo": "liberacion", "texto":
                    "%s devolvió %s, pero el registro decía que %s."
                    % (e["usuario"], imp, "era de %s" % dueno if dueno else "ya estaba libre")})

    # Orden de llegada: nadie debe obtener impresora mientras alguien que
    # pidió antes sigue esperando. "Llegar" es pedir la impresora
    # (t_solicitud). Y "seguía esperando" en el instante en que X obtuvo la
    # suya si todavía no había empezado su lectura ganadora ni se había
    # rendido (así, dos personas que entran en la misma carrera no cuentan
    # aquí: eso ya es un solape).
    def fin_espera(p):
        return p["t_revisa"] if p["t_revisa"] is not None else p["t_rendicion"]

    violaciones = []
    candidatos = [p for p in personas if p["orden_llegada"] is not None]
    for x in candidatos:
        if x["t_obtiene"] is None:
            continue
        for y in candidatos:
            if y["orden_llegada"] >= x["orden_llegada"] or y["t_solicitud"] is None:
                continue
            fin = fin_espera(y)
            if y["t_solicitud"] < x["t_obtiene"] and (fin is None or x["t_obtiene"] < fin):
                violaciones.append((x, y))
    if violaciones:
        violaciones.sort(key=lambda par: par[0]["t_obtiene"])
        x, y = violaciones[0]
        problemas.append({"tipo": "orden", "texto":
            "No se respetó el orden de llegada%s: %s (llegó en el puesto %d) imprimió antes que %s "
            "(puesto %d), que seguía esperando."
            % (" (%d veces)" % len(violaciones) if len(violaciones) > 1 else "",
               x["nombre"], x["orden_llegada"], y["nombre"], y["orden_llegada"])})

    # Todas las personas deben haber impreso.
    if sin_imprimir:
        tope = (" (el tope de espera de la simulación, %.1f s)" % tiempo_limite_s
                if tiempo_limite_s else "")
        problemas.append({"tipo": "sin_imprimir", "texto":
            "%s se rindi%s tras agotar el tiempo máximo de espera%s sin conseguir impresora."
            % (_lista(sin_imprimir), "ó" if len(sin_imprimir) == 1 else "eron", tope)})

    motivos = [m for m in ORDEN_MOTIVOS if any(p["tipo"] == m for p in problemas)]
    resumen = {
        "total": total,
        "imprimieron": sum(1 for p in personas if p["imprimio"]),
        "personas_sin_imprimir": sin_imprimir,
        "choques": len(choques),
        "max_simultaneos": maximo,
        "asignadas_de_mas": bool(en_conflicto),
        "esperaron_impresora": esperaron,
        "en_conflicto": en_conflicto,
        "impresoras_en_conflicto": impresoras_en_conflicto,
        "estado_final_correcto": estado_final_correcto,
        "orden_respetado": not violaciones,
        "motivos": motivos,
    }
    return len(problemas) == 0, problemas, resumen, choques


def ejecutar_una_vez(clave, cfg):
    version = VERSIONES[clave]
    tipo = version["tipo"]
    n, libres = cfg["usuarios"], cfg["impresoras_libres"]
    recurso = crear_recurso(clave, libres, cfg["pausa_ms"] / 1000)
    fisicas = ImpresorasFisicas(nombres_impresoras(libres))
    estado_inicial = recurso.estado()

    bitacora = []
    hilos = []
    comunes = dict(tiempo_pagina=cfg["tiempo_pagina_ms"] / 1000, reintento=cfg["reintento_ms"] / 1000,
                   tiempo_limite=cfg["tiempo_limite_s"])
    barrera = threading.Barrier(n)
    for i in range(n):
        nombre = NOMBRES[i] if i < len(NOMBRES) else "Usuario-%d" % (i + 1)
        hilos.append(Usuario(nombre, recurso, fisicas, barrera, bitacora, nombre_hilo="Hilo-%d" % (i + 1),
                             paginas=paginas_de(i), llegada=i * cfg["llegada_ms"] / 1000, **comunes))

    t0 = time.perf_counter()
    for h in hilos:
        h.start()
    for h in hilos:
        h.join()
    duracion_ms = round((time.perf_counter() - t0) * 1000, 3)
    estado_final = recurso.estado()

    def ms(t):
        return None if t is None else round((t - t0) * 1000, 3)

    por_hilo = {h.name: h for h in hilos}
    rendidos = {h.name for h in hilos if h.se_rindio}
    eventos = []
    for e in _colapsar_reintentos(sorted(bitacora, key=lambda e: e["t_inicio"]), rendidos):
        h = por_hilo[e["hilo"]]
        evento = {
            "hilo": e["hilo"],
            "id_hilo": h.ident,
            "usuario": h.nombre,
            "operacion": e["operacion"],
            "antes": e["antes"],
            "resultado": e["resultado"],
            "exito": _exito(e),
            "despues": e["despues"],
            "detalle": e["detalle"],
            "t_inicio": ms(e["t_inicio"]),
            "t_fin": ms(e["t_fin"]),
        }
        evento["resultado_texto"] = _texto_resultado(tipo, evento)
        eventos.append(evento)

    # Orden de llegada: instante en que cada persona pidió la impresora.
    # (Con candado, la fila de turnos atiende exactamente en ese orden.)
    primera_consulta = {}
    for e in eventos:
        if e["operacion"] not in ("imprimir", "esperar_impresora"):
            primera_consulta.setdefault(e["hilo"], e["t_inicio"])
    orden = sorted(hilos, key=lambda h: (ms(h.t_solicitud) if h.t_solicitud else float("inf"), h.name))
    orden_llegada = {h.name: i + 1 for i, h in enumerate(orden)}

    personas = []
    for h in hilos:
        propios = [e for e in eventos if e["hilo"] == h.name]
        asignado = next((e for e in propios if e["operacion"] == "asignar" and e["resultado"]), None)
        liberado = next((e for e in propios if e["operacion"] == "liberar"), None)
        rendicion = next((e for e in propios if e["operacion"] in ("esperar", "reintentar")
                          and e["detalle"].get("rindio")), None)
        espera_fisica = next((e for e in propios if e["operacion"] == "esperar_impresora"), None)
        t_solicitud = ms(h.t_solicitud)
        t_obtiene = asignado["t_fin"] if asignado else None
        personas.append({
            "hilo": h.name,
            "id_hilo": h.ident,
            "nombre": h.nombre,
            "orden_llegada": orden_llegada.get(h.name),
            "paginas": h.paginas,
            "impresora": h.resultado if isinstance(h.resultado, str) else None,
            "impresora_fisica": h.impresora_fisica,
            "intentos": h.intentos,
            "imprimio": liberado is not None,
            "se_rindio": h.se_rindio,
            "t_solicitud": t_solicitud,
            "t_consulta": primera_consulta.get(h.name),
            "t_revisa": asignado["t_inicio"] if asignado else None,
            "t_rendicion": rendicion["t_fin"] if rendicion else None,
            "t_obtiene": t_obtiene,
            "t_empieza_impresion": ms(h.t_empieza_impresion),
            "t_fin_impresion": ms(h.t_fin_impresion),
            "espera_impresora_ms": (round(espera_fisica["t_fin"] - espera_fisica["t_inicio"], 3)
                                    if espera_fisica else None),
            "t_libera": liberado["t_fin"] if liberado else None,
            "espera_ms": round(t_obtiene - t_solicitud, 3) if asignado else None,
        })

    correcto, problemas, resumen, choques = validar(tipo, estado_inicial, estado_final,
                                                    personas, libres, eventos,
                                                    cfg.get("tiempo_limite_s"))
    return {
        "clave": clave,
        "titulo": version["titulo"],
        "tipo": tipo,
        "mutex": version["mutex"],
        "estado_inicial": estado_inicial,
        "estado_final": estado_final,
        "eventos": eventos,
        "personas": personas,
        "choques": choques,
        "correcto": correcto,
        "problemas": problemas,
        "resumen": resumen,
        "duracion_ms": duracion_ms,
    }


def _entero(config, campo):
    minimo, maximo = LIMITES[campo]
    valor = config.get(campo, VALORES_POR_DEFECTO[campo])
    if isinstance(valor, bool) or (isinstance(valor, float) and not valor.is_integer()):
        raise ValueError("'%s' debe ser un número entero." % campo)
    try:
        valor = int(valor)
    except (TypeError, ValueError, OverflowError):
        raise ValueError("'%s' debe ser un número entero." % campo)
    if not minimo <= valor <= maximo:
        raise ValueError("'%s' debe estar entre %d y %d." % (campo, minimo, maximo))
    return valor


def estimar_repeticion_s(cfg):
    """Cota de la duración de una repetición: las impresiones por turnos.

    Cada impresora imprime un documento a la vez (con o sin candado), así
    que las impresiones van en serie por impresora; cada sección crítica
    retiene el candado durante la pausa y time.sleep suele excederse ~25 %,
    de ahí el factor. La misma cota sirve de tope para todas las versiones.
    """
    n, libres = cfg["usuarios"], cfg["impresoras_libres"]
    paginas = [paginas_de(i) for i in range(n)]
    tiempo_pagina = cfg["tiempo_pagina_ms"] / 1000
    pausa = cfg["pausa_ms"] / 1000
    llegadas = (n - 1) * cfg["llegada_ms"] / 1000
    sobrecarga = SOBRECARGA_SLEEP_S * (3 * n + 2)
    impresion = max(sum(paginas) * tiempo_pagina / min(n, libres), max(paginas) * tiempo_pagina)
    return 1.3 * (impresion + 2 * (n + 1) * pausa + llegadas) + sobrecarga


def leer_configuracion(config):
    if not isinstance(config, dict):
        raise ValueError("La configuración debe ser un objeto JSON.")
    versiones = config.get("versiones") or list(VERSIONES)
    if not isinstance(versiones, list) or not all(isinstance(v, str) for v in versiones):
        raise ValueError("'versiones' debe ser una lista de nombres de versión.")
    versiones = list(dict.fromkeys(versiones))          # Sin duplicados, en orden.
    desconocidas = [v for v in versiones if v not in VERSIONES]
    if desconocidas:
        raise ValueError("Versiones desconocidas: %s" % ", ".join(desconocidas))

    cfg = {"versiones": versiones}
    for campo in LIMITES:
        cfg[campo] = _entero(config, campo)

    por_repeticion = estimar_repeticion_s(cfg)
    estimado = cfg["repeticiones"] * len(versiones) * por_repeticion
    if estimado > TIEMPO_MAXIMO_S:
        maximas = int(TIEMPO_MAXIMO_S / (len(versiones) * por_repeticion))
        if maximas <= 0:
            consejo = "ni siquiera cabe una repetición: reduce personas, tiempo por página o pausa."
        else:
            consejo = ("con estos valores %s %s; también puedes reducir personas, tiempo por "
                       "página o pausa." % ("cabe" if maximas == 1 else "caben",
                                            _plural(maximas, "repetición", "repeticiones")))
        raise ValueError("La configuración tardaría unos %d s y el máximo es %d s: %s"
                         % (math.ceil(estimado), TIEMPO_MAXIMO_S, consejo))
    # Tope para que un hilo se rinda si algo sale muy mal (nunca debería ocurrir).
    cfg["tiempo_limite_s"] = round(max(2.0, 5 * por_repeticion), 3)
    cfg["estimado_s"] = round(estimado, 3)
    return cfg


def simular(config):
    """Punto de entrada usado por la interfaz web y por la consola."""
    cfg = leer_configuracion(config)
    resultados = []
    for clave in cfg["versiones"]:
        estadistica = {
            "repeticiones": cfg["repeticiones"], "correctas": 0, "inconsistentes": 0,
            "con_carrera": 0, "con_asignadas_de_mas": 0, "con_orden_roto": 0,
            "con_estado_final_incorrecto": 0, "con_personas_sin_imprimir": 0,
        }
        mostrada, numero_mostrado = None, 0
        for k in range(cfg["repeticiones"]):
            r = ejecutar_una_vez(clave, cfg)
            res = r["resumen"]
            estadistica["correctas" if r["correcto"] else "inconsistentes"] += 1
            estadistica["con_carrera"] += res["choques"] > 0
            estadistica["con_asignadas_de_mas"] += res["asignadas_de_mas"]
            estadistica["con_orden_roto"] += not res["orden_respetado"]
            estadistica["con_estado_final_incorrecto"] += not res["estado_final_correcto"]
            estadistica["con_personas_sin_imprimir"] += res["imprimieron"] < res["total"]
            # Se muestra en detalle la primera repetición que salió mal; si
            # todas salen bien, la primera.
            if mostrada is None or (mostrada["correcto"] and not r["correcto"]):
                mostrada, numero_mostrado = r, k + 1
        mostrada["estadistica"] = estadistica
        mostrada["repeticion_mostrada"] = numero_mostrado
        resultados.append(mostrada)
    return {"configuracion": cfg, "resultados": resultados}
