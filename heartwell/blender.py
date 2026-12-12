"""Build a native Blender library from a published Heartwell kit.

blender -b --factory-startup --python blender.py -- . Heartwell.blend
Supply a third argument (e.g. turA) to open just one module. Run in a fresh process.
"""
import hashlib
import json
from pathlib import Path
import sys

import bpy


def assemble(source, destination, selected):
    if destination.exists():
        raise FileExistsError(destination)
    models = json.loads((source / "manifest.json").read_text())["models"]
    if selected:
        models = {selected: models[selected]}
    # Import into a new empty document. Keep a standalone collection per module.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    layer = bpy.context.view_layer
    for name, meta in models.items():
        path = source / meta["file"]
        if hashlib.sha256(path.read_bytes()).hexdigest() != meta["sha256"]:
            raise ValueError(f"Checksum mismatch in {path}")
        collection = bpy.data.collections.new("Heartwell · " + name)
        scene.collection.children.link(collection)
        layer.active_layer_collection = layer.layer_collection.children[collection.name]
        existing = set(bpy.data.objects)
        status = bpy.ops.import_scene.gltf(filepath=str(path), import_pack_images=True)
        if "FINISHED" not in status:
            raise RuntimeError(f"Could not import {path}")
        objects = [o for o in bpy.data.objects if o not in existing]
        for obj in objects:
            if collection not in obj.users_collection:
                for current in list(obj.users_collection):
                    current.objects.unlink(obj)
                collection.objects.link(obj)
        triangles = sum(len(o.data.polygons) for o in objects if o.type == "MESH")
        if triangles != meta["triangles"]:
            raise ValueError(f"{name}: {triangles} faces, expected {meta['triangles']}")
        print(f"Imported {name}, {len(objects)} nodes and {triangles} triangles")
        for obj in objects:
            obj["heartwell_module"] = name
            if obj.type == "EMPTY":
                obj.empty_display_size = 0.17
            if not obj.parent:
                obj.name = "HW · " + name
        collection.hide_viewport = collection.hide_render = len(models) > 1 and name != "all"
    layer.active_layer_collection = layer.layer_collection
    bpy.ops.object.select_all(action="DESELECT")
    scene.frame_set(1)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                space = area.spaces.active
                space.overlay.show_extras = False
                space.region_3d.view_distance = 36
                space.region_3d.view_location = (0, 0, 6.7)
                space.shading.color_type = "MATERIAL"
                space.shading.show_cavity = True
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(destination), compress=True)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:]
    assemble(Path(args[0]).resolve(), Path(args[1]).resolve(), args[2] if len(args) > 2 else None)
