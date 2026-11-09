# Ratón animado (`mouse.glb`)

Ratón doméstico (*Mus musculus*) realista para el lavabo iluminado por la vela. Todo es
procedural: no usa imágenes ni modelos externos. Sale un GLB con esqueleto, piel y 11 animaciones,
la máscara de pelo para las «conchas» de three.js y un `meta.json` con medidas y puntos clave.

## Regenerar

Desde la raíz del proyecto (Blender 5.2, sin GPU, ~1 min):

```bash
B="C:/Users/josea/AppData/Local/Programs/Blender/blender.exe"
"$B" --background --factory-startup --python tools/blender/mouse/build_mouse.py
# comprobar el GLB (huesos, clips, bucles, triángulos, uñas contra la pared, penetraciones)
"$B" --background --factory-startup --python tools/blender/mouse/validate_glb.py -- [--frames 40]
# renders de prueba (Cycles, 900x675) en previews/
"$B" --background --factory-startup --python tools/blender/mouse/preview_mouse.py -- [--samples 40] [--only 01,06]
```

`build_mouse.py` escribe:

- `public/assets/blender/mouse.glb`: malla con piel, esqueleto y animaciones, texturas incrustadas.
- `public/assets/blender/mouse_fur.png`: máscara de pelo.
  - R = longitud (1 ≈ 3 mm), G = densidad, B = A = 1.
  - Mismas UV que `mouse_body`; en three.js se carga con `flipY = false`.
- `public/assets/blender/mouse.meta.json`: huesos, clips, puntos clave, medidas, contactos de `scratch`, etc.
- `tools/blender/mouse/mouse.blend`: con las texturas empaquetadas y la pared de ayuda `wall_helper` (no se exporta).
- `tools/blender/mouse/textures/`: las texturas intermedias.

Opciones de `build_mouse.py`:

- `--no-ao`: sin oclusión por vértice, algo más rápido.
- `--no-anim`: solo malla y esqueleto.
- `--blend`, `--out`, `--fur`, `--meta`, `--tex`: rutas de salida.
- `--texsize 1024`: tamaño de las texturas.

## Módulos

| fichero | qué hace |
|---|---|
| `ms_params.py` | Medidas y contrato: estaciones del perfil, filas de la malla, boca, cola, patas, orejas, ojos, huesos, pared, lista de clips |
| `ms_body.py` | Geometría (ejes glTF): tronco por secciones superelípticas más bultos (almohadillas, mejillas, hombros, ancas) con corte de la boca y la cola en la misma malla; orejas de dos capas; patas con dedos y uñas; ojos; bigotes; incisivos; interior de la boca (paladar, suelo y fondo unidos a los labios) |
| `ms_rig.py` | Esqueleto con los nombres exactos y pesos por regiones: columna por tramos, mandíbula, nariz, orejas, hombros y ancas que siguen a las patas, cola |
| `ms_tex.py` | Texturas: rasteriza la malla en UV (posición 3D y parte por texel); dirección del pelo y LIC; color agutí; piel desnuda; normales de mechones; ORM; máscara de pelo; materiales PBR |
| `ms_anim.py` | Poses procedurales e IK de dos huesos (levanta el talón si no llega; rodilla y codo nunca bajo el suelo); cola que se apoya en el suelo; los 11 clips; claves a 60 fps |
| `build_mouse.py` | Punto de entrada: monta todo, ajusta la pose de pared contra la malla deformada, guarda el `.blend`, exporta el GLB y el meta |
| `validate_glb.py` | Lee el GLB sin el importador de Blender y evalúa la piel como three.js para comprobar contactos y penetraciones |
| `preview_mouse.py` | Lavabo de porcelana (suelo y pared a 20°) con luz neutra o de vela; primeros planos y fotogramas de rear, scratch, hang, dead y bite |

## Contrato (resumen)

- **Ejes y origen.** Metros. El ratón mira a +Z, Y arriba y +X es su izquierda.
  - El origen está en el suelo, en el centro de las cuatro patas en reposo.
  - El hueso `root` no se anima nunca: las animaciones son en el sitio.
- **Pose de reposo.** La pose de enlace es la de `idle` en t = 0 (agachado).
- **Pared** (rear, scratch y slip).
  - Distancia con signo `d = sin20·y − cos20·(z − 0.040)`, positiva del lado del ratón.
  - En `scratch` las uñas (`fclaw_*`) se apoyan en el plano durante los intervalos de contacto del meta.
  - `rear` adelanta las patas traseras unos 5 cm para quedar de pie contra la pared; `slip` vuelve exactamente a `idle`.
- **Ejes de los huesos.** El Y local va de la cabeza a la cola del hueso y el X local ≈ +X glTF.
- **Materiales.**
  - `mouse_body`: textura de color (agutí con mechones), normal y ORM (R = AO, G = rugosidad).
  - `mouse_eye`: negro, rugosidad 0,05.
  - `mouse_whisker`: degradado de raíz oscura a punta clara.
  - `mouse_teeth` y `mouse_mouth`.

## Retoques típicos

- **Silueta.**
  - `STATIONS` en `ms_params.py` son las estaciones del perfil: semiancho, lomo, vientre y exponentes.
  - Los bultos están en `Trunk.bumps` de `ms_body.py`.
  - La densidad de la malla se controla con `trunk_rows()`, `N_HEAD` y `N_BODY` (cuerpo ≤ 9000 triángulos).
- **Cara.** `EYE_*` (tamaño, posición y cuánto sobresale), `EAR_*` (orejas) y `JAW_*` (boca).
- **Bigotes.** `build_whiskers()`: filas, longitudes, ángulos, curvatura y grosor.
- **Color y pelo.** En `paint_body()` de `ms_tex.py`:
  - `dors`, `vent`, `tip` y `band` son los colores agutí.
  - `lic(..., L=11)` controla la longitud de los mechones.
  - El bloque «máscara de pelo» fija las longitudes por zona.
- **Animaciones.** Funciones `clip_*` de `ms_anim.py`.
  - `SCR_STROKES` es el calendario y la altura de los arañazos.
  - `LEAN` es el ángulo de la mano contra la pared.
  - `WALK_STRIDE` y `RUN_SPEED` fijan la velocidad de suelo, que también va en el meta.
  - `Reared` contiene la inclinación del cuerpo, la distancia del hombro a la pared y la altura de la grupa.
    `Reared.solve()` las corrige midiendo la malla deformada.
- **Tras cualquier cambio.** Ejecutar `validate_glb.py`.
  - Error de contacto en `scratch` ≤ 2 mm.
  - Nada atraviesa la pared salvo las puntas de las uñas (y los bigotes).
  - Suelo ≈ 0 en los clips de apoyo.
