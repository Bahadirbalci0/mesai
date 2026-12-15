"""Blender → sprite (headless). Builds a model, renders it from the 4 iso directions with an
orthographic camera (rot X 60°, Z 45° + k·90°), 64×64, no anti-aliasing, transparent background.

    blender -b -P tools/sprites/render_sheet.py -- <model> <out_dir>

Then: python tools/sprites/quantize.py <out_dir>  (snaps to the 32-colour palette).
Models are defined in MODELS below (simple, flat-shaded); add new ones there."""
import math
import sys
from pathlib import Path

import bpy  # noqa: provided by Blender


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, rgb):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*rgb, 1)
    return m


def cube(loc, size, m):
    bpy.ops.mesh.primitive_cube_add(location=loc)
    o = bpy.context.active_object
    o.scale = (size[0] / 2, size[1] / 2, size[2] / 2)
    o.data.materials.append(m)
    return o


def srgb(h):
    v = [int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in v)


def armchair():
    cloth = mat("cloth", srgb("#0099db"))
    wood = mat("wood", srgb("#733e39"))
    cube((0, 0, 0.25), (1.0, 0.9, 0.3), cloth)  # seat
    cube((0, 0.4, 0.65), (1.0, 0.18, 0.75), cloth)  # back
    cube((-0.48, 0, 0.45), (0.14, 0.9, 0.45), cloth)  # arms
    cube((0.48, 0, 0.45), (0.14, 0.9, 0.45), cloth)
    for x in (-0.42, 0.42):
        for y in (-0.35, 0.35):
            cube((x, y, 0.05), (0.08, 0.08, 0.1), wood)


MODELS = {"armchair": armchair}


def render(model, out):
    clear()
    MODELS[model]()
    scn = bpy.context.scene
    scn.render.engine = "BLENDER_WORKBENCH"
    scn.display.shading.light = "STUDIO"
    scn.display.shading.color_type = "MATERIAL"
    scn.display.shading.show_object_outline = False
    scn.render.film_transparent = True
    scn.render.resolution_x = scn.render.resolution_y = 64
    scn.render.filter_size = 0.0
    scn.display.render_aa = "OFF"
    scn.view_settings.view_transform = "Standard"
    scn.view_settings.exposure = 1.3
    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 2.4
    cam = bpy.data.objects.new("cam", cam_data)
    scn.collection.objects.link(cam)
    scn.camera = cam
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    for k, name in enumerate(("se", "sw", "nw", "ne")):
        a = math.radians(45 + 90 * k)
        d = 10
        cam.location = (d * math.sin(a) * math.sin(math.radians(60)), -d * math.cos(a) * math.sin(math.radians(60)), d * math.cos(math.radians(60)) + 0.4)
        cam.rotation_euler = (math.radians(60), 0, a)
        scn.render.filepath = str(out / f"{model}_{name}.png")
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1 :]
    render(argv[0], argv[1])
