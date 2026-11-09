# Amparo, la niña tapiada (`crawler.glb` y `crawler_arm.glb`)

El monstruo del final: Amparo, niña de 8 años (1,22 m de pie), muerta hace décadas, que se arrastra
con su vestido de primera comunión de los años 50. Aparte va su antebrazo derecho desnudo, que sale
del agujero del armario y agarra la muñeca del jugador. Todo es procedural (no usa imágenes ni
modelos externos): escultura por campos de distancia, tela simulada, pelo con mechones y texturas
pintadas con numpy.

## Regenerar

Desde la raíz del proyecto (Blender 5.2, sin GPU):

```bash
B="C:/Users/josea/AppData/Local/Programs/Blender/blender.exe"
"$B" --background --factory-startup --python tools/blender/crawler/build_crawler.py   # ~75 s
"$B" --background --factory-startup --python tools/blender/crawler/build_arm.py       # ~25 s (después del anterior)
# comprobar: huesos, clips, bucles, triángulos, texturas, suelo, agarre y reimportación en Blender
"$B" --background --factory-startup --python tools/blender/crawler/validate_glb.py -- [--frames 16]
# renders de prueba (Cycles, luz de vela a ~1 m y relleno frío)
"$B" --background --factory-startup --python tools/blender/crawler/preview_crawler.py -- --out <carpeta> [--samples 48] [--only crawl,lunge,emerge,arm,back]
```

Salidas:

- `public/assets/blender/crawler.glb`: niña con esqueleto, piel, 9 animaciones y 8 texturas incrustadas.
- `public/assets/blender/crawler_arm.glb`: antebrazo y mano con esqueleto, piel, 4 animaciones y 3 texturas.
- `public/assets/blender/crawler.meta.json`: contrato de los dos (la sección `arm` la escribe `build_arm.py`).
- `tools/blender/crawler/crawler.blend` y `textures/`: para revisar (no se usan en el juego).

## Módulos

| fichero | qué hace |
|---|---|
| `cw_skel.py` | Huesos (nombres exactos), referencia de pie, cinemática directa con IK de dos huesos para los brazos y pose de enlace tumbada |
| `cw_body.py` | Anatomía por SDF: cada pieza se esculpe de pie con su hueso y se mueve a la pose tumbada; regiones con su resolución (cabeza 1 mm, brazo 0,8 mm...); uñas largas y rotas |
| `cw_cloth.py` | Cuerpo de encaje y mangas por rayos sobre el campo del cuerpo; falda y velo con la tela de Blender; fajín y lazo, corona de azahar, tiras de encaje y flecos |
| `cw_hair.py` | Mechones con raíces en el casquete, caída con Verlet y choques; tarjetas con alfa |
| `cw_rig.py` | Esqueleto de Blender y pesos: piel por distancia a las piezas de cada hueso, mandíbula por geometría, vestido por cadenas de huesos, falda, velo y pelo con reglas propias |
| `cw_anim.py` | Los 9 clips, corrección de suelo, muelles del pelo y del velo (sienten la raíz) y escritura de acciones a 60 fps |
| `cw_tex.py` | Rasterizado en UV, normales finas tomadas del SDF, pintura de piel, vestido y recortes; materiales glTF |
| `cw_meta.py`, `cw_glb.py` | meta.json (puntos clave leídos del propio GLB) y lector de GLB que evalúa la piel como three.js |
| `cw_sdf.py`, `cw_util.py` | Copias de `religious/sdf.py` y `mouse/ms_util.py` con añadidos |
| `build_crawler.py`, `build_arm.py` | Puntos de entrada |
| `validate_glb.py`, `preview_crawler.py` | Comprobación y renders |

## Contrato (resumen)

- **Ejes y origen.** Metros. Mira a +Z, Y arriba, +X es su izquierda. Origen en el suelo bajo las caderas.
  El hueso `root` no se anima nunca.
- **Pose de enlace.** Tumbada boca abajo, pecho algo alzado sobre los antebrazos, cabeza levantada mirando
  al frente, manos apoyadas en las yemas, piernas estiradas con los empeines en el suelo.
- **Huesos.** `root, hips, spine1-3, neck, head, jaw, clavicle/upperarm/forearm/hand_L/R`,
  dedos `thumb|index|middle|ring|pinky_1|2_L/R`, `thigh/shin/foot_L/R`, `hair_F, hair_B, veil`.
  Y local a lo largo del hueso; X local ≈ +X glTF (clavículas: X ≈ arriba).
- **Clips (60 fps, en el sitio).**

  | clip | s | bucle | raíz (la aplica el juego) |
  |---|---|---|---|
  | `crawl` | 1,6 | sí | 0,42 m por ciclo en +Z (0,26 m/s) |
  | `crawl_fast` | 0,8 | sí | 0,36 m por ciclo (0,45 m/s) |
  | `emerge` | 2,5 | no | 1,40 m en +Z con curva |
  | `dodge_L` / `dodge_R` | 0,25 | no | ±0,60 m en X con curva |
  | `lunge` | 0,5 | no | 1,0 m en +Z con curva; manos a ~1,27-1,29 m |
  | `hit_back` | 0,6 | no | −0,50 m en Z con curva |
  | `death` | 1,6 | no | 0 |
  | `idle_prone` | 3,0 | sí | 0 |

  Las curvas van en `root_motion.<clip>.curve_t_x_z` (tiempo, X y Z acumulados).
- **Puntos clave** (`keypoints`): cabeza, ojos, boca, barbilla, pecho, caderas, palmas, yemas, codos,
  rodillas y pies, con su hueso y su desplazamiento local (`bone.localToWorld(offset)` en three.js).
- **Salida del agujero.** Cara de la pared en z = +0,62 respecto a la raíz al empezar; agujero de
  0,62 × 0,48 m al ras del suelo en un tabique de 12 cm. Al final la pose es la de `crawl` en t = 0.
- **Materiales.** `crawler_skin` (piel, guante, casquete de pelo, boca), `crawler_eye` (ojos mates y
  húmedos), `crawler_dress` (doble cara), `crawler_cutout` (pelo, velo, encajes y flecos; MASK 0,5,
  doble cara; el tul tiene alfa 0,78, así que también sirve en BLEND).
- **Brazo** (`arm` en el meta). Origen en el codo, apunta a +Z, palma hacia −Y. Huesos `arm_root`
  (quieto), `forearm` (se traslada en Z), `hand` y los dedos sin sufijo. Clips `emerge` 0,35 s
  (sale 0,35 m), `grab` 0,2 s, `squeeze` 0,6 s en bucle y `release` 0,5 s. Cilindro de agarre de
  6 cm con centro en (0, 0, 0,42) y eje X; cara del agujero en z ≥ `wall_face_z`.

## Retoques típicos

- **Pose de enlace.** `bind_pose()` en `cw_skel.py`; si cambia, revisar el suelo con `validate_glb.py`.
- **Cara.** `head_pieces()` en `cw_body.py` (labios, párpados, cuencas, boca entreabierta) y
  `paint_head()` en `cw_tex.py` (venas, cuencas oscuras, labios agrietados, dientes).
- **Vestido.** Largo y bajo roto en `build_skirt_initial()`; forma del cuerpo y mangas en
  `build_bodice()` y `build_sleeve()`; manchas y encaje en `paint_dress()`.
- **Velo y pelo.** `build_veil_initial()`; raíces y largos en `root_points()` de `cw_hair.py`.
- **Animaciones.** Constantes `CRAWL`, `CRAWL_FAST`, `EMERGE_*`, `DODGE_*`, `LUNGE_*`, `HIT_*` y las
  funciones `clip_*` de `cw_anim.py`; muelles del pelo en `SPRING`.
- **Agarre del brazo.** `solve_grab()` y `clip_arm()` en `build_arm.py`.

## Problemas conocidos

- La falda está tendida en el suelo y va pesada a caderas y muslos: en algunos momentos se hunde
  hasta ~1-1,7 cm (final de las esquivas, salto, golpe). En el bajo lleva hasta un 30 % de espinilla
  para que las pantorrillas no salgan por la tela.
- El velo con MASK queda opaco (blanco), no transparente como el tul.
- Dos huesos por dedo: la última falange va doblada de fábrica (12°).
- El GLB de la niña pesa ~4,3 MB (8 texturas de 1024 y 9 clips con 45 huesos muestreados a 60 fps).
