"""Interfaz web del Sistema de Impresoras en Red.

Ejecutar:  python src/app.py   y abrir http://127.0.0.1:5050
"""

import os

from flask import Flask, jsonify, render_template, request

from simulacion import LIMITES, VERSIONES, simular

app = Flask(__name__)
app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 0   # Siempre servir CSS/JS actualizados.


@app.get("/")
def inicio():
    versiones = [{"clave": k, "titulo": v["titulo"]} for k, v in VERSIONES.items()]
    return render_template("index.html", versiones=versiones, limites=LIMITES)


@app.post("/api/simular")
def api_simular():
    config = request.get_json(silent=True) or {}
    try:
        return jsonify(simular(config))
    except ValueError as error:
        return jsonify({"error": str(error)}), 400


if __name__ == "__main__":
    puerto = int(os.environ.get("PORT", "5050"))
    print("Interfaz web en http://127.0.0.1:%d" % puerto)
    app.run(host="127.0.0.1", port=puerto, debug=False)
