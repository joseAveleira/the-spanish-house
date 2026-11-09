# La cabeza de debajo de la cama (`underbed_head.glb`)

La que te mira un segundo desde debajo de la cama 1 la segunda vez que te agachas a mirar
(`src/world/house/underbed.js`). Cabeza de niña chupada, de piel gris oscura, ojos amarillos y pelo
negro mojado, tumbada de lado sobre la mejilla derecha. Todo procedural, con las herramientas de
Amparo (`tools/blender/crawler`: `cw_sdf.py`, `cw_util.py`, `cw_tex.py`): misma escala y misma cara
de base, más hundida.

## Regenerar

Desde la raíz del proyecto (Blender 5.2, sin GPU):

```bash
B="C:/Users/josea/AppData/Local/Programs/Blender/blender.exe"
"$B" --background --factory-startup --python tools/blender/underbed/build_underbed_head.py -- [--tex <carpeta>]   # ~40 s
# renders de comprobación (Cycles: bajo el somier, con una vela a la altura de quien se agacha)
"$B" --background --factory-startup --python tools/blender/underbed/preview_underbed.py -- --out <carpeta> [--samples 40]
```

## Contrato

- **Ejes y origen.** Metros. La cara mira a +Z (algo girada hacia arriba, 16°), la coronilla a −X, el
  cuello a +X y la mejilla derecha apoyada (y aplastada) en el suelo. Origen en el suelo bajo el punto
  medio de los ojos. El juego la gira en Y para que te mire y la refleja en X si el pelo cabe mejor
  hacia el otro lado.
- **Mallas (dos llamadas).** `underbed_head` (piel y ojos: material `underbed_skin`, con color, normal,
  ORM de 1024 y emisivo de 512 solo en los iris) y `underbed_hair` (mechones en tarjetas: material
  `underbed_hair`, recorte alfa, doble cara, 512). ~5,9k + ~2k triángulos.
- **Nodos vacíos.** `ub_eyes` (punto medio de los ojos), `ub_eyeL` (el de arriba), `ub_eyeR`, `ub_mouth`.
- **Mirada.** Los ojos miran a (0, 0,36, 0,75): alguien agachado a unos 75 cm.

## Módulos

| fichero | qué hace |
|---|---|
| `ub_head.py` | Piezas SDF (de pie) y pose tumbada, casquete de pelo, ojos (casquete delantero), raíces y caída del pelo mojado (se pega a la piel y se tiende en el suelo lejos de la cara), tarjetas, pintura de piel/ojos y textura del pelo |
| `build_underbed_head.py` | Punto de entrada: malla, diezmado, UV, AO, texturas, materiales glTF, nodos y exportación |
| `preview_underbed.py` | Renders de comprobación |

## Retoques típicos

- **Cara.** `head_pieces()` (cuencas, sienes, mejillas, párpados, boca) y `paint()` (colores `SKIN`,
  venas, cuencas, labios, dientes, polvo del lado del suelo).
- **Ojos.** El iris y la pupila en `paint()` (ángulos `th`); su brillo en el juego, `TUNING.underbed.eyeGlow`.
- **Pelo.** `hair_roots()` (grupos, anchos, largos, hacia dónde se tiende) y `simulate()`.
