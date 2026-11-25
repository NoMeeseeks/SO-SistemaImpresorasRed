// Captura: render limpio del canvas con una cámara canónica (no sembrada, sin
// parallax), a 2× con tope, y toDataURL en la MISMA tarea que el render
// (el renderer no conserva el búfer de dibujo entre cuadros).

import * as THREE from "three";

const _tam = new THREE.Vector2();

export function capturar(renderer, escena, vista, { aspecto = 16 / 10, maxAncho = 2048 } = {}) {
  const base = Math.max(960, renderer.domElement.clientWidth * 2);
  const ancho = Math.min(maxAncho, Math.round(base));
  const alto = Math.round(ancho / aspecto);
  const cam = new THREE.PerspectiveCamera(vista.fov || 32, aspecto, 0.1, 100);
  cam.position.set(vista.pos[0], vista.pos[1], vista.pos[2]);
  cam.lookAt(vista.mira[0], vista.mira[1], vista.mira[2]);
  cam.updateProjectionMatrix();

  const pixelRatio = renderer.getPixelRatio();
  renderer.getSize(_tam);
  renderer.setPixelRatio(1);
  renderer.setSize(ancho, alto, false);
  renderer.render(escena, cam);
  const url = renderer.domElement.toDataURL("image/png");
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(_tam.x, _tam.y, false);
  return { url, ancho, alto };
}

// Decodifica las imágenes antes de seguir (así window.print no imprime huecos).
export async function decodificar(capturas) {
  await Promise.all(capturas.map(async (c) => {
    const img = new Image();
    img.src = c.url;
    try { await img.decode(); } catch (_) { /* el navegador imprimirá lo que tenga */ }
    c.imagen = img;
  }));
  return capturas;
}
