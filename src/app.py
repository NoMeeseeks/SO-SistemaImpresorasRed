"""Interfaz web del Sistema de Impresoras en Red.

Ejecutar:  python src/app.py   y abrir http://127.0.0.1:5050
"""

import mimetypes
import os

from flask import Flask, jsonify, render_template, request, url_for

from simulacion import LIMITES, VALORES_POR_DEFECTO, VERSIONES, simular

# En Windows los .js pueden registrarse como text/plain, y el navegador rechaza
# cargar módulos ES con ese tipo. Se declara el tipo correcto explícitamente.
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("font/ttf", ".ttf")
mimetypes.add_type("font/woff2", ".woff2")

app = Flask(__name__)
app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 0   # Siempre servir CSS/JS actualizados.
app.json.sort_keys = False                    # Conservar el orden IMP-1, IMP-2, ..., IMP-10.

VERSION_THREE = "0.169.0"
RUTA_THREE = "vendor/three/three.module.js"
CDN_THREE = "https://cdn.jsdelivr.net/npm/three@%s/build/three.module.js" % VERSION_THREE
FUENTES = ["BarlowCondensed-Bold.ttf", "AtkinsonHyperlegible-Regular.ttf", "AtkinsonHyperlegible-Bold.ttf"]


def _hay_estatico(ruta):
    return os.path.exists(os.path.join(app.static_folder, ruta))


@app.get("/")
def inicio():
    versiones = [{"clave": k, "titulo": v["titulo"]} for k, v in VERSIONES.items()]
    # Three.js se sirve vendorizado si scripts/vendorizar.sh ya lo descargó;
    # si no, desde el CDN (la escena 3D necesita red hasta vendorizarlo).
    three_local = _hay_estatico(RUTA_THREE)
    three_url = url_for("static", filename=RUTA_THREE) if three_local else CDN_THREE
    fuentes_locales = all(_hay_estatico("fonts/" + f) for f in FUENTES)
    return render_template("index.html", versiones=versiones, limites=LIMITES,
                           defectos=VALORES_POR_DEFECTO, three_url=three_url,
                           three_local=three_local, fuentes_locales=fuentes_locales)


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
    print("Sistema de Impresoras en Red → http://127.0.0.1:%d" % puerto)
    app.run(host="127.0.0.1", port=puerto, debug=False)
