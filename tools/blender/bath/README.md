# Baño viejo: lavabo de pie, inodoro de tanque alto y llave inglesa

Generador procedural para Blender 5.2 (sin interfaz, solo CPU). No usa imágenes ni modelos
externos: la geometría se construye con numpy y las texturas se pintan en 3D sobre el atlas UV.

| Salida (`public/assets/blender/`) | Tris | Materiales |
|---|---|---|
| `bath_sink.glb` | ~5.5k | `sink_porcelain` (loza), `sink_fittings` (grifos, tapitas C/F, rejilla, tapón, cadenilla) |
| `bath_toilet.glb` | ~5k | `toilet_porcelain`, `toilet_wood`, `toilet_iron`, `toilet_chain` (alfa recortado, doble cara) |
| `wrench.glb` | ~1.4k | `wrench_steel` |
| `bath_props.meta.json` | | cajas, triángulos, posiciones clave y desviación medida de la pila |

## Regenerar

Desde la raíz del proyecto (`B` = ruta a `blender.exe`):

```bash
"$B" --background --factory-startup --python tools/blender/bath/build_bath.py
# solo una pieza, sin hornear AO ni guardar el .blend (para iterar):
"$B" --background --factory-startup --python tools/blender/bath/build_bath.py -- --only sink --no-ao --no-blend
# renders de comprobación (reimporta los .glb; luz neutra y de vela, 960x720 como máximo):
"$B" --background --factory-startup --python tools/blender/bath/preview_bath.py -- --only sink,toilet,wrench --samples 24
```

La pasada completa tarda unos 3-4 min. Guarda las texturas en `textures/` y la escena con las tres
piezas en `bath_props.blend`. Las vistas previas van a `previews/`.

## Módulos

| fichero | qué hace |
|---|---|
| `build_bath.py` | entrada: construye, pinta, hornea AO, exporta y escribe el `.meta.json` (mide la pila sobre el GLB exportado) |
| `bt_sink.py` | lavabo: forma analítica de la pila, contorno, columnas, pie tulipa, grifos de cruceta, rejilla, tapón, cadenilla |
| `bt_sink_tex.py` | texturas del lavabo: cuarteado, grietas, desconchones, churretes de óxido, mugre, cal; cromo gastado, cardenillo |
| `bt_toilet.py` | inodoro: taza por secciones, asiento y tapa (pivote en las bisagras), cisterna, ménsulas, tubos, palanca, cadena |
| `bt_toilet_tex.py` | texturas del inodoro: loza con sarro, madera barnizada gastada, hierro crema con óxido y relieve |
| `bt_wrench.py` | llave inglesa: cuerpo extruido con chaflanes, mandíbula móvil, sinfín; óxido y mugre; puntos de colisión |
| `bt_parts.py` | piezas con islas UV (rejillas repartidas en islas, placas extruidas con chaflán) y empaquetado |
| `bt_paint.py` | lienzo de texels, cuarteado (Voronoi 3D), grietas, manchas, churretes, guardado color/ORM/normal |
| `bt_util.py` | ejes glTF↔Blender, mallas, ruido, rasterizado UV, materiales glTF, horneado AO, exportación, lector de GLB |
| `preview_bath.py` | escenas de prueba (azulejo, suelo de barro, luz neutra o vela) |

## Cómo está hecho

- Todo se calcula en ejes glTF (Y arriba, +Z al frente, metros) y se pasa a Blender al crear el objeto.
- **Pila del lavabo**: cada columna es un semiplano vertical por el eje de la pila; su perfil sigue
  exactamente la fórmula del juego (fondo y = 0.660, `ax(h) = 0.085 + 0.47 h`, `az(h) = 0.065 + 0.36 h`),
  con el empalme r = 0.015 y el borde r = 0.010 construidos en ese semiplano. El mismo perfil sigue por la
  encimera, el faldón y la panza: un solo cuerpo sin costuras. `analytic_deviation()` compara cualquier punto
  con la forma analítica; `build_bath.py` muestrea los triángulos de la cavidad del GLB final.
- **Texturas**: se rasteriza la malla en el espacio UV para saber la posición 3D de cada texel y se
  pinta con ruido 3D (las grietas y churretes cruzan islas sin cortes). Atlas: loza 1024² (ORM 512²),
  grifería 512², madera 512², hierro 1024², llave 512². ORM: R = 1, G rugosidad, B metal.
- **AO**: horneado con Cycles a 512² y multiplicado en el color (la luz de vela no usa aoMap).
- Materiales Principled sin transmisión ni clearcoat; las caras planas de las placas llevan vértices propios.

## Retoques típicos

- Forma de la pila: constantes al principio de `bt_sink.py` (no tocar `Y0`, `BX`, `KX`... sin cambiar el juego).
- Suciedad de la loza: `paint_porcelain()` en `bt_sink_tex.py` (`chips`, grietas en `param_crack`, `drip_path`).
- Desgaste de los grifos: `paint_fittings()` (umbral de `loss` = cromo perdido, `verd` = cardenillo).
- Óxido de la cisterna: `paint_iron()` (`bloom`, `chip`); la madera en `paint_wood()` (`wear`).
- Llave: contornos `head_outline()` / `jaw_outline()` en coordenadas de la boca (a, b), inclinación `ALPHA`.
