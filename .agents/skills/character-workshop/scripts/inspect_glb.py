"""Offline GLB 2 inventory. Reads only JSON metadata, never external resources."""
import argparse
import json
import struct
from pathlib import Path


def inspect(path):
    with path.open("rb") as stream:
        header = stream.read(20)
        if len(header) < 20:
            raise ValueError("Truncated header")
        magic, version, size, length, kind = struct.unpack("<4sIII4s", header)
        if (magic, version, kind) != (b"glTF", 2, b"JSON"):
            raise ValueError("Expected a GLB 2 container with JSON first")
        if size != path.stat().st_size or length > size - 20 or length % 4:
            raise ValueError("Invalid GLB or JSON length")
        doc = json.loads(stream.read(length).decode("utf-8"))
    accessors = doc.get("accessors", [])

    def count(index):
        if type(index) is not int or not 0 <= index < len(accessors):
            raise ValueError("Invalid accessor reference")
        n = accessors[index]["count"]
        if type(n) is not int or n < 1:
            raise ValueError("Invalid accessor count")
        return n

    # Count each mesh definition once, regardless of scene instances or LOD.
    triangles = primitives = morphs = colors = uv = weighted = other = 0
    for mesh in doc.get("meshes", []):
        for prim in mesh["primitives"]:
            attr = prim["attributes"]
            n = count(prim["indices"] if "indices" in prim else attr["POSITION"])
            mode = prim.get("mode", 4)
            if mode == 4:
                if n % 3:
                    raise ValueError("Incomplete triangle")
                triangles += n // 3
            elif mode in (5, 6):
                triangles += max(0, n - 2)
            else:
                other += 1
            primitives += 1
            morphs += bool(prim.get("targets"))
            colors += "COLOR_0" in attr
            uv += "TEXCOORD_0" in attr
            weighted += "WEIGHTS_0" in attr and "JOINTS_0" in attr
    refs = [r for group in ("buffers", "images") for r in doc.get(group, [])]
    external = sum("uri" in r and not r["uri"].lower().startswith("data:") for r in refs)
    extensions = doc.get("extensions", {})
    vrm = extensions.get("VRMC_vrm", extensions.get("VRM", {}))
    return {
        "file": path.name, "bytes": size, "mesh_definition_triangles": triangles,
        "primitives": primitives, "non_triangle_primitives": other,
        "with_morphs": morphs, "with_vertex_colors": colors, "with_uv0": uv,
        "with_skin_attributes": weighted, "skins": len(doc.get("skins", [])),
        "motions": len(doc.get("animations", [])), "materials": len(doc.get("materials", [])),
        "images": len(doc.get("images", [])), "external_resources": external,
        "vrm_spec": vrm.get("specVersion"),
        "required_extensions": doc.get("extensionsRequired", []),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", nargs="+", type=Path)
    args = parser.parse_args()
    reports = []
    for file in args.files:
        try:
            reports.append(inspect(file))
        except (OSError, KeyError, TypeError, AttributeError, ValueError) as error:
            parser.error(f"{file.name}: {error}")
    print(json.dumps(reports, indent=2, ensure_ascii=False))
