# Telas simuladas (Blender, headless)

Cuatro telas con simulación de cloth en Blender 5.2 (Cycles CPU solo para vistas previas).
Cada script genera su `.glb` en `public/assets/blender/` y al final lo reimporta y valida.

| Script | Salida | Espacio local (glTF) |
|---|---|---|
| `bedspread.py` | `bedspread.glb` (colcha, embozo, colchón + almohada) | cama: largo en X (cabecero +X), origen = origen de `old_bed_frame` girado |
| `mirror_cloth.py` | `mirror_cloth.glb` (paño de luto) | el del espejo `ornate_mirror_01` (frente +Z, pared en z = 0) |
| `towel.py` | `towel.glb` (toalla de hilo) | palanganero de `props.js` (frente +Z) |
| `shawl.py` | `shawl.glb` (mantón con fleco) | silla de enea de `props.js` (frente +Z) |

## Regenerar

Desde la raíz del repo (`<blender>` = ruta a `blender.exe`):

```bash
<blender> --background --factory-startup --python tools/blender/cloth/bedspread.py
<blender> --background --factory-startup --python tools/blender/cloth/mirror_cloth.py
<blender> --background --factory-startup --python tools/blender/cloth/towel.py
<blender> --background --factory-startup --python tools/blender/cloth/shawl.py
# opciones tras "--":  --preview <carpeta>  (renders vela/neutra)   --out <glb>   --retex (rehace la textura)
<blender> --background --factory-startup --python tools/blender/cloth/validate.py
```

Tiempos aproximados (CPU): colcha 1 min, resto < 30 s.

## Cómo están hechas

- `common.py`: utilidades (ejes glTF↔Blender, rejillas con UV, cloth/colisión, horneado,
  diezmado, materiales, exportación, validación y vistas previas).
- Las telas empiezan **ya colocadas** a lo largo de un perfil (por encima de la cama, sobre
  la barra, sobre el respaldo…) y la simulación solo las asienta: así no atraviesan nada.
- La forma de reposo va en una clave `rest` **plana**; en ella se mete un poco de tela de más
  en los bajos (ondas) y un ruido suave (arrugas). Los parámetros están arriba de cada script.
- Los colisionadores procedurales necesitan normales hacia fuera (`C.recalc_normals`):
  con normales invertidas la tela se pega al objeto.
- Texturas generadas con numpy en `textures/` (`towel_linen.jpg`, `shawl_wool.png` con alfa).

## Notas

- Colcha y sábana: UV en metros (1 unidad = 1 m) para repetir la textura de ganchillo.
- La toalla se simuló sobre una barra **recta** a y = 0.98 (encargo) apoyada en el borde de la
  jofaina de `props.js`; si cambia el palanganero hay que volver a simularla.
- El mantón usa la silla de `rushChair()`; la punta que descansa en el asiento va sujeta.
