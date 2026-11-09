# -*- coding: utf-8 -*-
"""Reimporta los .glb de telas en una escena limpia e imprime un resumen (tris, caja, nombres).

Uso:
  blender --background --factory-startup --python tools/blender/cloth/validate.py -- [glb ...]
Sin argumentos valida los cuatro de public/assets/blender/.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402

files = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
if not files:
    files = [os.path.join(C.OUT_DIR, n + '.glb') for n in ('bedspread', 'mirror_cloth', 'towel', 'shawl')]
for f in files:
    C.validate(f)
