# La máquina de escribir del despacho (typewriter.glb)

Una máquina de oficina de los años 40-50 a lo Olivetti, como las que hacía la Hispano Olivetti y había
en todos los ayuntamientos, con una marca inventada («HISPANIA»). Todo es procedural: no usa imágenes
ni modelos externos (las letras de las teclas salen de la fuente por defecto de Blender, rasterizadas
en el atlas).

- Carcasa de fundición en gris verdoso martelé, con la junta de los costados, la pintura gastada en
  los cantos y algo de brillo.
- Teclado abierto de teclas redondas (aro cromado, cara negra, letra blanca; con Ñ y Ç) sobre sus
  varillas, la barra espaciadora y la cesta de las barras de tipos asomando por la boca de la tapa.
- Las dos bobinas con la cinta negra y roja.
- El carro: rodillo de goma, mandos de baquelita, sujetapapeles con sus rodillos, palanca de retorno,
  palanca de soltar el papel, regla, topes de margen y la mesa del papel detrás.

## Contrato

- Ejes glTF: Y arriba, metros. El teclado mira a +Z; origen en la mesa, en el centro de la planta
  (0,36 × 0,30; con los mandos y la palanca, unos 0,43 de ancho; 0,22 de alto).
- Una malla, `typewriter` (unos 7,7k triángulos), con un material, `typewriter`: atlas de 1024² con
  color, ORM (R oclusión, G rugosidad, B metal) y normales, en JPEG. La oclusión va también en el
  color, porque la vela (luz puntual) no usa `aoMap`.
- Un nodo vacío, `tw_sheet`: dónde sale la hoja del rodillo (delante del rodillo, a media altura) y su
  giro (inclinada hacia atrás). Lo usa `P.typewriter()` (src/world/props/study.js) para que la hoja de
  studypapers.js («Lo que está, está.») quede metida en el rodillo.
- `public/assets/blender/typewriter.meta.json`: triángulos, nodos, la pose de la hoja y el rodillo.
- Si el GLB falta, `P.typewriter()` hace una máquina sencilla con el atlas del despacho.

## Regenerar

Desde la raíz del proyecto (Blender 5.2, sin GPU, de 1 a 5 min según la carga):

```bash
B="C:/Users/josea/AppData/Local/Programs/Blender/blender.exe"
"$B" --background --factory-startup --python tools/blender/typewriter/build_typewriter.py
# prueba rápida sin AO, en otro sitio:
"$B" --background --factory-startup --python tools/blender/typewriter/build_typewriter.py -- --no-ao --out /ruta/prueba.glb
# renders de comprobación (Cycles) a la luz de una vela, con una hoja de prueba en 'tw_sheet'
# (usar rutas absolutas para la carpeta de salida):
"$B" --background --factory-startup --python tools/blender/typewriter/preview_typewriter.py -- public/assets/blender/typewriter.glb /ruta/absoluta/previews 24 three,front,keys,side
```

## Archivos

- `build_typewriter.py`: monta las piezas, empaqueta el atlas, hornea el AO, pinta y exporta.
- `tw_model.py`: las piezas (carcasa, teclado, cesta, bobinas, carro) y la pose de la hoja.
- `tw_parts.py`: ayudas de modelado (prismas, cajas redondeadas, tornos, tubos, letras).
- `tw_paint.py`: la pintura sobre el atlas (martelé, cromados, goma, baquelita, letras, desgaste).
- `tw_util.py`: atlas, rasterizado, horneado y exportación (como en los trofeos).
- `preview_typewriter.py`: los renders de comprobación.
- `textures/`: el atlas que sale de la última construcción (color, ORM, normales).
