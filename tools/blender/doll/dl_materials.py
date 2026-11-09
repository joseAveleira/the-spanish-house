# Materiales PBR (Principled BSDF) compatibles con glTF: color = textura x color de vértice (AO).
import bpy

# nombre: (rugosidad, color base si no hay textura, doble cara, recorte alfa)
SPEC = {
    "doll_porcelain": (0.46, (0.80, 0.70, 0.62, 1), False, False),
    "doll_eyes": (0.05, (0.05, 0.03, 0.02, 1), False, False),
    "doll_hair": (0.58, (0.05, 0.03, 0.02, 1), False, False),
    "doll_dress": (0.86, (0.78, 0.72, 0.60, 1), True, True),
    "doll_shoes": (0.36, (0.02, 0.02, 0.02, 1), False, False),
}


def _sock(socks, ident):
    """Socket por identificador (el nodo Mix repite nombres: A, B, Factor...)."""
    return next(s for s in socks if s.identifier == ident)


def make_material(name, image=None, vcol=None, normal=None, normal_strength=1.0):
    rough, base, double, clip = SPEC[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (-300, 0)
    out.location = (0, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Base Color"].default_value = base
    color_src = None
    tex = None
    if image is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = image
        tex.location = (-900, 0)
        tex.extension = 'REPEAT'
        color_src = tex.outputs["Color"]
    if vcol:
        va = nt.nodes.new("ShaderNodeVertexColor")
        va.layer_name = vcol
        va.location = (-900, 300)
        if color_src is not None:
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = 'RGBA'
            mix.blend_type = 'MULTIPLY'
            _sock(mix.inputs, "Factor_Float").default_value = 1.0
            mix.location = (-600, 100)
            nt.links.new(va.outputs["Color"], _sock(mix.inputs, "A_Color"))
            nt.links.new(color_src, _sock(mix.inputs, "B_Color"))
            color_src = _sock(mix.outputs, "Result_Color")
        else:
            color_src = va.outputs["Color"]
    if color_src is not None:
        nt.links.new(color_src, bsdf.inputs["Base Color"])
    if clip and tex is not None:
        # recorte alfa (glTF alphaMode MASK, corte 0.5)
        rnd = nt.nodes.new("ShaderNodeMath")
        rnd.operation = 'ROUND'
        rnd.location = (-600, -250)
        nt.links.new(tex.outputs["Alpha"], rnd.inputs[0])
        nt.links.new(rnd.outputs["Value"], bsdf.inputs["Alpha"])
        try:
            m.surface_render_method = 'DITHERED'
        except Exception:
            pass
    if normal is not None:
        nt_img = nt.nodes.new("ShaderNodeTexImage")
        nt_img.image = normal
        nt_img.image.colorspace_settings.name = 'Non-Color'
        nt_img.location = (-900, -500)
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = normal_strength
        nm.location = (-600, -500)
        nt.links.new(nt_img.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    m.use_backface_culling = not double
    return m


def make_all(images=None, vcol=None, normals=None):
    images = images or {}
    normals = normals or {}
    return {n: make_material(n, images.get(n), vcol, normals.get(n)) for n in SPEC}
