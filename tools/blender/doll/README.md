# Muñeca antigua (doll.glb)

Muñeca de composición/biscuit de los años 30-50 (tipo Mariquita Pérez), sentada sobre la
cama con las manos en el regazo. Todo es procedural: no usa imágenes ni modelos externos.

## Regenerar

Desde la raíz del proyecto (Blender 5.2, sin GPU):

```bash
blender --background --factory-startup --python tools/blender/doll/build_doll.py
blender --background --factory-startup --python tools/blender/doll/preview_doll.py -- --out <carpeta> [--extra]
```

- `build_doll.py` pinta las texturas (`textures/`), modela, simula la falda con la tela de
  Blender (~15 s), hornea AO a color de vértice y exporta `public/assets/blender/doll.glb`.
  Opciones: `--out`, `--tex`, `--blend fichero.blend` (para revisarlo), `--no-ao`.
- `preview_doll.py` reimporta el GLB, imprime triángulos/bbox/materiales, comprueba que la
  cabeza puede girar ±80° sin que el pelo atraviese el cuerpo y hace renders (Cycles).

## Módulos

| fichero | qué hace |
|---|---|
| `dl_params.py` | medidas y pose (torso, cabeza, brazos, piernas, falda, presupuesto) |
| `dl_head.py` | cabeza por SDF + proyección radial, ojos de cristal, peluca y tirabuzones |
| `dl_body.py` | vestido, esclavina, fajín, falda simulada, bombachos, brazos/manos, piernas, merceditas |
| `dl_textures.py` | texturas pintadas con numpy (cara con craquelado y grieta, iris, pelo + normal, encaje, zapatos) |
| `dl_materials.py` | materiales PBR exportables a glTF (textura × color de vértice, recorte alfa) |
| `dl_util.py` | ruido, SDF, mallas desde numpy, tubos, utilidades de Blender |

## Retoques típicos

- Gesto de la cara: `HEAD_TILT`, `GAZE_UP`, `GAZE_IN` (`dl_params.py`); forma en `head_sdf()`.
- Pintura de la cara: `paint_porcelain()` (rubor, pestañas, labios, grieta, desconchón...).
- Pelo: `hairline_el()` (contorno de la peluca) y `RINGLET_AZ` / `RINGLET_ZMIN` (tirabuzones;
  `RINGLET_ZMIN` evita que choquen con los hombros cuando la cabeza gira).
- Falda: `SKIRT_*` en `dl_params.py` y la rigidez de la tela en `build_skirt()`.
- Presupuesto: `TRI_BUDGET` (la falda se diezma con lo que sobre) y `HEAD_SKIN_TRIS`.
