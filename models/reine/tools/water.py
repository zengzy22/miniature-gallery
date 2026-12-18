"""Generate the reduced edition's water mesh after bake.py --simple.
The distance attribute measures the rendered zero contour, including filled quays.
"""

import gzip
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
import triangle

public = Path(__file__).resolve().parents[1] / "public"
data = gzip.decompress((public / "ground-simple.bin").read_bytes())
n, t = map(int, np.frombuffer(data, "<u4", count=2))
p = np.frombuffer(data, "<f4", count=3 * n, offset=8).reshape(-1, 3)
f = np.frombuffer(data, "<u4", count=3 * t, offset=8 + 16 * n).reshape(-1, 3)

# Intersect the actual terrain triangles with the sea plane. One edge goes
# down and another up. Subdivide long runs to measure lateral distances.
tri = p[f[np.min(p[f, 1], axis=1) <= 0]]


def crossings(tri):
    a, b = tri, np.roll(tri, 1, axis=1)
    mask = (a[:, :, 1] > 0) & (b[:, :, 1] <= 0)
    a, b = a[mask], b[mask]
    return (a + (b - a) * (a[:, 1] / (a[:, 1] - b[:, 1]))[:, None])[:, [0, 2]]


a, b = crossings(tri), crossings(tri[:, ::-1])
points = [a, b]
for scale in range(1, 6):
    mask = np.linalg.norm(a - b, axis=1) > 0.1 * 2 ** (scale - 1)
    for frac in np.arange(1, 2**scale, 2) / 2**scale:
        points.append(a[mask] + (b[mask] - a[mask]) * frac)
tree = cKDTree(np.vstack(points))

# Adapt the sea triangulation to headlands. Only the first few metres need
# fine sampling. Open water lighting is evaluated analytically in world space.
tiles = [np.array([[-566, -560], [-566, 466], [566, -560], [566, 466]])]
for step, radius in [(16, 2048), (4, 16), (1, 6), (0.5, 2.15)]:
    z, x = np.mgrid[-560:466:step, -566:566:step]
    v = np.column_stack([x.ravel(), z.ravel()])
    d = tree.query(v, distance_upper_bound=radius)[0]
    tiles.append(v[d < radius])
v = np.unique(np.vstack(tiles), axis=0)
d = tree.query(v, distance_upper_bound=15)[0]
d = np.minimum(d, 15.0)
mesh = triangle.triangulate({"vertices": v}, "Q")
faces = mesh["triangles"][:, ::-1].astype("<u4")
# half-unit grid, and 1/128 unit distance precision
coords = np.column_stack([v * 2, np.round(d * 128)]).astype("<i2")
print("Coast mesh", len(v), "vertices", len(faces), "triangles")
with gzip.GzipFile(public / "sea.bin", "wb", mtime=0) as file:
    file.write(np.array([len(v), len(faces)], "<u4").tobytes())
    file.write(coords.tobytes())
    file.write(faces.tobytes())
