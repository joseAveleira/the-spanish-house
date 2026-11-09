# Imaginería religiosa (Blender, headless)

Genera dos modelos para el dormitorio del velatorio:

| Script | Salida | Tris | Materiales |
|---|---|---|---|
| `build_corpus.py` | `public/assets/blender/corpus.glb` | ~5.85k | `corpus_silver` |
| `build_virgin.py` | `public/assets/blender/virgin.glb` | ~7.55k | `virgin_mantle`, `virgin_skin`, `virgin_silver`, `virgin_lace` |

```bash
B="C:/Users/josea/AppData/Local/Programs/Blender/blender.exe"
"$B" --background --factory-startup --python tools/blender/religious/build_corpus.py
"$B" --background --factory-startup --python tools/blender/religious/build_virgin.py
# render de comprobación (vela + luz neutra + detalle):
"$B" --background --factory-startup --python tools/blender/religious/preview.py -- public/assets/blender/corpus.glb <carpeta> corpus
```

Cada script acaba reimportando el `.glb` y listando triángulos, caja (ejes glTF), nombres e imágenes.

## Cómo está hecho

- `sdf.py`: escultura con campos de distancia en numpy (elipsoides, conos redondeados, cajas,
  uniones suaves) y malla por *surface nets*. Sirve para anatomía: cuerpo del Cristo, caras y manos.
- `blutil.py`: utilidades de Blender (malla desde numpy, diezmado, UV, horneado, materiales PBR
  compatibles con glTF, exportación y validación).
- `meshkit.py`: piezas explícitas con UV analíticas (tornos, tubos, placas, cintas).
- `tex2d.py` + `virgin_tex.py`: pintura procedural 2D (bordado en oro, encarnadura, encaje, plata).

Corpus: escultura alta (~500k tris, rejilla de 0,5 mm) → diezmado → UV → horneado de normales y de
la oclusión (calculada sobre el campo) → color, ORM (R oclusión, G rugosidad, B metal) y normales.

Para retocar: la pose del Cristo está en las constantes del principio de `build_corpus.py`
(`HIP`, `KNEE`, `ANKLE`, `ATLAS`, `R_HEAD`, `arm_joints`); el perfil del manto en las de
`build_virgin.py` (`Y_T`, `A_HEM`, `B_HEM`, `BELL`, `opening`...). Los colores y el bordado, en `virgin_tex.py`.

Virgen: se modela a 23 cm y se exporta a `H_FINAL` = 22 cm (ráfaga incluida), de pie con el bajo del
manto en y = 0 y la cara a +Z. Manto de campana de terciopelo azul con cenefa de roleos y festón, galón
en los bordes, ramos y estrellas y, en la espalda (lo primero que se ve: está castigada de cara a la
pared), el anagrama de María coronado entre laureles (`monogram`, `MONO_Y`). Cara algo mayor
(`FACE_S`), con ojos de cristal abombados y brillantes que miran al frente. Corona, ráfaga, cetro y
lo del Niño, de plata cincelada con pátina (`silver_textures`). Barre al girar un radio de 6,6 cm
abajo y ≤ 5,6 cm por encima: las flores del fanal van por fuera.

El fanal no está aquí: la peana torneada, la peanita dorada, el terciopelo, las flores de tela y de
cera y la campana de cristal los hace el juego (`src/world/props/religious.js`, `virginDome`).
