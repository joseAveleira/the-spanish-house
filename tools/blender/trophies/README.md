# Trofeos de caza del despacho (trophies.glb)

Los trofeos del abuelo, cazador duro y antiguo (Zamora, años 40-70): ciervo de busto, jabalí,
cuernas de corzo y perdiz roja disecada. Todo es procedural: no usa imágenes ni modelos externos.

| Nodo raíz | Qué es | Tris | Caja (m, ejes glTF) |
|---|---|---|---|
| `deer_head` | ciervo ibérico de busto, 11 puntas (6 + 5), escudo de nogal 0,40 × 0,55 | ~6,6k | 0,74 × 1,17 × 0,55 |
| `boar_head` | jabalí con la boca abierta, colmillos y cresta de cerdas; escudo 0,38 × 0,50 | ~4,8k | 0,38 × 0,50 × 0,45 |
| `roe_antlers` | casquete de corzo blanqueado, cuernas perladas de 3 + 3 puntas, peana ovalada con placa de latón | ~1,9k | 0,17 × 0,38 × 0,10 |
| `partridge` | perdiz roja de pie sobre peana torneada | ~1,7k | 0,14 × 0,29 × 0,30 |

## Contrato

- Ejes glTF: Y arriba, metros. Cada pieza es un nodo raíz sin transformación (T = 0, R = identidad).
- Trofeos de pared (`deer_head`, `boar_head`, `roe_antlers`):
  - origen en el centro de la cara trasera de la peana (el plano de la pared, z = 0);
  - la pieza sale hacia +Z y Y es arriba;
  - la cara trasera no existe (va contra la pared).
- Pieza de pie (`partridge`): origen en el centro de la base de la peana, mira hacia +Z.
- Un solo material, `trophy_atlas`, con un atlas de 1024² para todo:
  - color, ORM (R oclusión, G rugosidad, B metal) y normales, en JPEG;
  - la oclusión va también multiplicada en el color, porque la vela (luz puntual) no usa `aoMap`.
- Lectura a la vela:
  - pelo mate (rugosidad 0,8-0,9) y polvoriento por arriba;
  - ojos de cristal muy brillantes (0,035);
  - peanas con barniz satinado (0,3-0,4) y los filos del bisel gastados;
  - puntas de las cuernas pulidas.
- Sin pelo de conchas ni tarjetas con alfa: el pelo es solo textura y normales.
  - Las siluetas desgreñadas (melena del ciervo, cresta del jabalí) son geometría.
- `public/assets/blender/trophies.meta.json`: triángulos, cajas, centros de los ojos y altura de la peana de la perdiz.

## Regenerar

Desde la raíz del proyecto (Blender 5.2, sin GPU, ~1,5 min):

```bash
B="C:/Users/josea/AppData/Local/Programs/Blender/blender.exe"
"$B" --background --factory-startup --python tools/blender/trophies/build_trophies.py
# prueba rápida con rejillas más gruesas y sin AO:
"$B" --background --factory-startup --python tools/blender/trophies/build_trophies.py -- --res 1.7 --no-ao
# renders de comprobación (vela cálida a ~1 m y relleno frío muy tenue):
"$B" --background --factory-startup --python tools/blender/trophies/preview_trophies.py -- public/assets/blender/trophies.glb <carpeta> 48
```

Opciones de `build_trophies.py`: `--out`, `--res` (multiplica el paso de las rejillas SDF), `--no-ao`,
`--ao-samples`, `--blend fichero.blend`. Al final reimporta el GLB y lista nodos, triángulos, cajas e imágenes.

## Cómo está hecho

1. Cabezas, casquete y cuerpo de la perdiz: campos de distancia con numpy (`sdf.py`, copia de
   `religious/sdf.py` que evalúa por rebanadas para gastar menos memoria) → *surface nets* → diezmado.
2. Cuernas, colmillos, patas, ojos, peanas y latón: mallas explícitas (`tr_antler.py`, `tr_plaque.py`).
   - El contorno del escudo es una cadena de arcos tangentes, así el bisel tallado no se cruza.
3. UV:
   - las mallas diezmadas se proyectan sobre una copia suavizada (pocas islas grandes) y luego se
     desenvuelven de forma conforme con esas costuras;
   - todo se empaqueta en un único atlas con densidades relativas (`DENS` en `build_trophies.py`).
4. AO con Cycles (los trofeos separados 2 m, con pared o suelo de ayuda) y oclusión fina del campo SDF.
5. Pintura en 3D sobre el atlas (`tr_paint.py` y la función `paint()` de cada pieza):
   - cada texel sabe su posición, normal, tangente MikkTSpace y etiqueta;
   - el pelo son mechones por LIC en 3D a lo largo de una dirección de pelo (sin costuras entre islas);
   - la normal "horneada" sale del gradiente del campo SDF, escrita en el espacio tangente que exporta
     el GLB, y se mezcla con la de los mechones.

## Módulos

| fichero | qué hace |
|---|---|
| `build_trophies.py` | entrada: construye, empaqueta, hornea AO, pinta, exporta, escribe el meta y valida |
| `tr_deer.py` | ciervo: postura (`PITCH`, `HEAD_ORIGIN`), SDF de cabeza/cuello/orejas, ojos, cuernas, pintura |
| `tr_boar.py` | jabalí: cabeza, mandíbula abierta (`JAW_OPEN`), lengua, dientes, cresta, colmillos, pintura |
| `tr_roe.py` | corzo: casquete, cuernas retorcidas y perladas, peana ovalada, placa de latón, pintura |
| `tr_partridge.py` | perdiz: cuerpo, cabeza, pico, alas, cola, patas, peana (`STAND_PROFILE`), plumaje |
| `tr_plaque.py` | escudo con bisel, óvalo, peana torneada y plaquita de latón |
| `tr_antler.py` | vara y candiles en tubos cónicos, roseta de perlas |
| `tr_paint.py` | nogal barnizado, cuerna, ojo de cristal, pelo (LIC 3D), latón, hueso, polvo |
| `tr_util.py` | ejes, ruido, mallas, UV y atlas, rasterizado con tangentes, imágenes, material, AO, exportación |
| `preview_trophies.py` | pared de yeso, repisa y vela: vista general, ciervo de cerca, jabalí + corzo + perdiz |

## Retoques típicos

- Proyección y postura del ciervo: `PITCH` y `HEAD_ORIGIN` en `tr_deer.py`.
  - Las cuernas: `ctrl` (vara) y las llamadas a `add_tine()` (candiles) en `antlers()`.
- Colores del pelo: las mezclas `base = U.mix(...)` de cada `paint()`.
  - Polvo: `TP.dust(..., cantidad)`.
- Brillo del cristal de los ojos: `cv.rough[sel] = 0.035` en `glass_eye()`.
  - Barniz: `cv.rough` en `walnut()`.
- Presupuestos: `HEAD_TRIS`, `SKULL_TRIS`, `BODY_TRIS` (parte diezmada), y los pasos de los tubos.
