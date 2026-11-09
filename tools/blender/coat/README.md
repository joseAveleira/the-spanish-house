# Perchero con abrigo, boina y bastón (`coat_rack.glb`)

Generador procedural para Blender (sin interfaz). Salida: `public/assets/blender/coat_rack.glb`.

```bash
# regenerar (desde la raíz del proyecto)
blender --background --factory-startup --python tools/blender/coat/build_coat_rack.py
# con previsualizaciones Cycles (CPU) en una carpeta
blender --background --factory-startup --python tools/blender/coat/build_coat_rack.py -- --preview CARPETA --samples 32
# comprobar el .glb (nodos, triángulos, caja en ejes glTF, materiales, imágenes)
blender --background --factory-startup --python tools/blender/coat/validate_glb.py -- public/assets/blender/coat_rack.glb
```

| fichero | qué hace |
|---|---|
| `build_coat_rack.py` | entrada: materiales, objetos, jerarquía, exportación |
| `cr_coat.py` | abrigo: tablas de forma por alturas (`BODY`, `EDGE`), pliegues (`FOLDS`, `DRAG`), solapas, mangas |
| `cr_props.py` | tabla, ganchos de latón (perfil `HOOK_CTRL`), boina, bastón |
| `cr_textures.py` | texturas numpy repetibles + reducción de `wood_table_worn` (Poly Haven, CC0) |
| `cr_mesh.py` | utilidades (ejes glTF→Blender, tubos, rejillas, orientación de caras) |
| `cr_preview.py` | escena de prueba: luz de vela y luz neutra |

Todo se calcula en ejes glTF (pared en z=0, frente +Z, Y arriba, metros). `_build/` guarda las
texturas intermedias y se regenera en cada ejecución.

## Figurante: perchero de pie con abrigo, sombrero, bufanda y botas (`coat_figure.glb`)

La ilusión clásica del cine de terror. De lejos y con poca luz se lee como un hombre quieto. De
cerca, a la luz de la vela, se ven el poste torneado, el trípode, la copa de madera bajo el sombrero
y las botas vacías.

- Salida: `public/assets/blender/coat_figure.glb`, más `coat_figure.blend` en esta carpeta.
- Ejes: origen en el suelo en el eje del poste, frente +Z, Y arriba, metros.

```bash
blender --background --factory-startup --python tools/blender/coat/build_coat_figure.py
# con previsualizaciones EEVEE (todas, o solo algunas con --shots a_,d_)
blender --background --factory-startup --python tools/blender/coat/build_coat_figure.py -- --preview tools/blender/coat/previews_figure
blender --background --factory-startup --python tools/blender/coat/validate_glb.py -- public/assets/blender/coat_figure.glb
```

| fichero | qué hace |
|---|---|
| `build_coat_figure.py` | entrada: materiales, objetos, medidas clave, cruces entre piezas (`[cruces]`), exportación y `.blend` |
| `cf_coat.py` | abrigo "puesto", basado en `cr_coat.py`: cuerpo redondo, hombros cuadrados de percha ancha, cuello subido, mangas que caen como brazos |
| `cf_props.py` | perchero torneado: copa bajo el sombrero que rellena la "cara", 4 ganchos curvos bajo los hombros, trípode con una pata entre las botas. También la fedora, la bufanda y las botas altas |
| `cf_textures.py` | lana marengo, fieltro con cinta, punto grueso, cuero gastado con polvo y nogal oscuro (`wood_table_worn`, CC0) |
| `cf_preview.py` | pruebas: silueta pura a 4 y 6 m, de lejos con vela tenue y a contraluz, de cerca con vela, y luz neutra |

**Nodos.** Hijos de `coat_figure`:

- mallas: `stand`, `coat`, `scarf`, `hat`, `boot_L` y `boot_R`, separables para quitar o mover piezas;
- vacío `head`: centro de la "cara".

**Medidas.**

| pieza | medida |
|---|---|
| hombros | línea a 1.47–1.49 m; puntas a ~1.44 m, con 44–47 cm de hombro a hombro |
| ala del sombrero | 1.636 m delante, 1.681 m detrás |
| copa del sombrero | 1.786 m |
| bajo del abrigo | 0.50 m |
| botas | caña hasta 0.46 m, separadas 0.21 m |
| total | 12 348 triángulos, texturas JPEG de 512² |

Las proporciones se tocan en `BODY`, `SLEEVE_CTRL` y `COLLAR_H` (abrigo) y en `HAT_*`, `SCARF_*`,
`BOOT*` y `POLE_PROF` (resto). Las patas traseras del trípode van a ±140° para dejar sitio a los
talones: si se mueven las botas, conviene mirar que `[cruces]` siga en 0.
