"""Interfaz web del Sistema de Impresoras en Red.

Ejecutar:  python src/app.py   y abrir http://127.0.0.1:5050
"""

import os

from flask import Flask, jsonify, render_template, request

from simulacion import LIMITES, VALORES_POR_DEFECTO, VERSIONES, simular

app = Flask(__name__)
app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 0   # Siempre servir CSS/JS actualizados.
app.json.sort_keys = False                    # Conservar el orden IMP-1, IMP-2, ..., IMP-10.


@app.get("/")
def inicio():
    versiones = [{"clave": k, "titulo": v["titulo"]} for k, v in VERSIONES.items()]
    return render_template("index.html", versiones=versiones, limites=LIMITES,
                           defectos=VALORES_POR_DEFECTO)


@app.post("/api/simular")
def api_simular():
    config = request.get_json(silent=True)
    if config is None:
        if request.data:                       # Había cuerpo, pero no es JSON válido.
            return jsonify({"error": "El cuerpo de la petición no es JSON válido."}), 400
        config = {}
    if not isinstance(config, dict):
        return jsonify({"error": "El cuerpo de la petición debe ser un objeto JSON."}), 400
    try:
        return jsonify(simular(config))
    except ValueError as error:                # Configuración inválida.
        return jsonify({"error": str(error)}), 400
    except Exception as error:                 # Cualquier otro fallo, también como JSON legible.
        return jsonify({"error": "Error interno del servidor: %s" % error}), 500


if __name__ == "__main__":
    puerto = int(os.environ.get("PORT", "5050"))
    print("Interfaz web en http://127.0.0.1:%d" % puerto)
    app.run(host="127.0.0.1", port=puerto, debug=False)
