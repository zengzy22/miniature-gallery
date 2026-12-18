"""Bake Reine's constrained terrain. Run from a cache with dem/X-Y.png
and vec/X-Y.pbf at z14 (8784..8791, 3925..3931). No runtime GIS calls.
Use --fetch to populate the cache. Run again with --simple for the reduced mesh.
Dependencies: numpy, scipy, Pillow, shapely>=2, mapbox-vector-tile, triangle.
"""

import math, json, gzip
from pathlib import Path
import urllib.request
import sys

simple = "--simple" in sys.argv
import triangle
import mapbox_vector_tile as m, numpy as np
from shapely.geometry import shape, box, LineString, Point
import shapely as sh
from PIL import Image, ImageDraw
from scipy import ndimage as nd


def xw(u):
    return (u / 16384 * 360 - 193.0955) * 111320 * math.cos(math.radians(67.9355)) / 6


def zw(v):
    return (
        (67.9355 - np.degrees(np.arctan(np.sinh(math.pi * (1 - v / 8192)))))
        * 111045
        / 6
    )


from collections import defaultdict

layers = defaultdict(list)
dem = np.zeros((7 * 256, 8 * 256))
tiles = [(x, y) for x in range(8784, 8792) for y in range(3925, 3932)]
# The timestamp pins the OpenMapTiles snapshot. Keep a copy for offline use.
if "--fetch" in sys.argv:
    for x, y in tiles:
        for folder, ext, url in [
            ("dem", "png", "https://s3.amazonaws.com/elevation-tiles-prod/terrarium"),
            ("vec", "pbf", "https://tiles.openfreemap.org/planet/20261122_124456_pt"),
        ]:
            Path(folder).mkdir(exist_ok=True)
            target = Path(folder) / f"{x}-{y}.{ext}"
            if target.exists():
                continue
            with urllib.request.urlopen(
                f"{url}/14/{x}/{y}.{ext}", timeout=40
            ) as response:
                data = response.read()
            if data[:2] == bytes.fromhex("1f8b"):
                data = gzip.decompress(data)
            target.write_bytes(data)
for x, y in tiles:
    fn = f"vec/{x}-{y}.pbf"

    x, y = map(int, fn.split("/")[-1][:-4].split("-"))
    i, j = (x - 8784) * 256, (y - 3925) * 256
    a = np.array(
        Image.open(fn.replace("vec", "dem").replace("pbf", "png")).convert("RGB"), float
    )
    dem[j : j + 256, i : i + 256] = (
        a[:, :, 0] * 256 + a[:, :, 1] + a[:, :, 2] / 256 - 32768
    )
    d = m.decode(open(fn, "rb").read(), default_options={"y_coord_down": True})
    for k in [
        "water",
        "transportation",
        "landuse",
        "landcover",
        "mountain_peak",
        "poi",
    ]:
        for f in d.get(k, {}).get("features", []):
            p = f["properties"]
            g = sh.make_valid(shape(f["geometry"])).intersection(box(0, 0, 4096, 4096))
            if g.is_empty:
                continue
            g = sh.transform(
                g,
                lambda a: np.column_stack(
                    [xw(x + a[:, 0] / 4096), zw(y + a[:, 1] / 4096)]
                ),
            )
            name = (
                k
                + ":"
                + p.get("class", "")
                + (":" + p["brunnel"] if "brunnel" in p else "")
            )
            layers[name].append(g)
print({k: len(v) for k, v in layers.items() if not k.startswith("poi")})
print(dem.min(), dem.max())
out = str(Path(__file__).resolve().parents[1] / "public") + "/"
gis = json.load(open(out + "reine_gis.json"))


def parts(g):
    if g.geom_type.startswith("Multi") or g.geom_type == "GeometryCollection":
        for a in g.geoms:
            yield from parts(a)
    elif not g.is_empty:
        yield g


def draw(g, dr, col, proj, width=1):
    for a in parts(g):
        if a.geom_type == "Polygon":
            dr.polygon([proj(*p) for p in a.exterior.coords], fill=col)
            for r in a.interiors:
                dr.polygon([proj(*p) for p in r.coords], fill=0)
        if a.geom_type == "LineString":
            dr.line([proj(*p) for p in a.coords], fill=col, width=width, joint="curve")


ocean = sh.union_all(layers["water:ocean"], grid_size=0.02).buffer(0.035).buffer(-0.035)


def raster(shapes, w, h, x, z, s):
    im = Image.new("L", (w, h))
    dr = ImageDraw.Draw(im)
    for g in shapes:
        draw(g, dr, 255, lambda a, b: ((a - x) * s + 0.5, (b - z) * s + 0.5))
    return np.array(im)


roads = defaultdict(list)
for k, r in [
    ("trunk", 0.78),
    ("tertiary", 0.64),
    ("minor", 0.52),
    ("service", 0.38),
    ("track", 0.22),
    ("path", 0.24),
]:
    for a in layers["transportation:" + k]:
        for b in parts(a):
            if b.geom_type == "LineString" and b.length > 0.01:
                roads[r].append(b)


# Merge tile fragments first. Pull corners back symmetrically and use
# quadratic tangents so that bends have the same width as straight runs.
def soften(line):
    p = np.array(line.coords)
    if len(p) < 3:
        return line
    q = [p[0]]
    for a, b, c in zip(p, p[1:], p[2:]):
        u, v = a - b, c - b
        l, r = np.linalg.norm(u), np.linalg.norm(v)
        if min(l, r) < 0.005:
            continue
        d = min(l * 0.42, r * 0.42, 1.45)
        if u @ v / (l * r) < -0.997:
            q.append(b)
            continue
        for t in np.linspace(0, 1, 9):
            q.append(b + d * ((1 - t) ** 2 * u / l + t * t * v / r))
    q.append(p[-1])
    return LineString(q).simplify(0.003)


for w0, lines in roads.items():
    merged = sh.line_merge(sh.union_all(lines, grid_size=0.015))
    roads[w0] = [soften(g) for g in parts(merged) if g.length > 0.04]
# Map-specific review. Hamnøy has a narrow access loop and a redundant
# lay-by stub. Keep the island in the loop, meet the path at the true node.
for radius, curves in roads.items():
    cleaned = []
    for g in curves:
        p = list(g.coords)

        def at(x, z, end=0):
            return math.dist(p[end], (x, z)) < 0.05

        if at(276.585, -182.49):
            continue
        if at(264.63, -183.72):
            p = [
                (264.58, -184.28),
                (266.98, -184.41),
                (267.61, -184.13),
                (268.05, -183.43),
                (268.54, -181.43),
            ]
            g = soften(LineString(p))
        if at(266.19, -181.08) and at(269.94, -175.185, -1):
            g = LineString(p[:-1] + [(269.595, -175.605)])
        if at(269.595, -175.605):
            g = soften(LineString([p[0], (269.99, -174.68)] + p[3:]))
        # Offshore pier access is carried by timber piles, never a DEM embankment.
        if radius < 0.32 and ocean.contains(g.interpolate(0.5, normalized=True)):
            continue
        # The wharf apron needs a setback from the concrete cap. Tie every
        # cross-aisle into the real centreline, not its shoulder.
        # Square up the service lane to the E10 on Sakrisøy and keep a
        # real verge between the bypass and the timber store.
        if at(102.435, -115.2):
            g = LineString([(103.52, -114.49)] + p[1:])
        if at(-64.83, 49.29):
            g = LineString([(-63.45, 49.20)] + p[1:])
        if at(-40.905, 47.43) and at(-37.2, 45.675, -1):
            from shapely.ops import substring

            g = substring(g, 0, g.length - 0.46)
        if at(-4.635, 14.715) and at(2.505, 20.76, -1):
            g = LineString(p + [(3.96, 22.07)])
        if at(-11.445, 10.725):
            g = LineString([(-8.115, 11.445)] + p)
        if at(-8.115, 11.445) and at(-11.85, 13.635, -1):
            g = LineString(p + [(-13.02, 14.31)])
        cleaned.append(g)
    roads[radius] = cleaned
bridges = []
for g in layers["transportation:trunk:bridge"]:
    for a in parts(g):
        bridges.append(
            dict(
                line=np.array(a.coords).round(3).tolist(),
                rise=round(min(3.1, a.length * (0.033 if a.length < 8 else 0.074)), 2),
            )
        )
walks = [
    np.array(a.simplify(0.025).coords).round(3).tolist()
    for v in roads.values()
    for a in v
]
piers = [
    np.array(a.coords).round(3).tolist()
    for g in layers["transportation:pier"]
    for a in parts(g)
    if a.geom_type == "LineString" and a.length > 0.48
]
from shapely.geometry import Polygon
from shapely.ops import nearest_points

houses = [Polygon(b["outer"]).buffer(0) for b in gis["buildings"]]
yard = [
    Polygon(a)
    for a in [
        [
            (-32, 10),
            (-17, 8),
            (-6, 4),
            (11, 3),
            (42, -16),
            (44.4, -12.6),
            (0, 27.4),
            (-21, 25),
        ],
        [(-64, 11), (-53, 4), (-43, 10), (-53, 20), (-60, 21)],
        [(-53, -10), (-45, -6), (-43, 3), (-56, 5)],
        [(97, -118), (104, -121), (120, -115), (128, -109), (118, -103), (108, -110)],
        [(249, -218), (256, -217), (271, -203), (263, -195), (251, -200)],
    ]
]
# Loading aprons, turning heads and the harbour yard.
for x, z, r in [
    (-63.36, 49.22, 1.13),
    (-9.4, 48.8, 1.64),
    (-27, 7, 1.25),
    (-6, 13, 1.8),
    (3, 21, 1.7),
    (-22, 35, 1.9),
    (122, -115, 1.4),
]:
    yard.append(Point(x, z).buffer(r))


def buffers(radii, plus=0):
    return [a.buffer(r + plus, quad_segs=12) for r in radii for a in roads[r]]


# Signed distance to the surveyed shoreline and graded road bench in metres/6.
grid = (2265, 2053, -566, -560, 2)
sea = raster([ocean], *grid) > 0
sd = (nd.distance_transform_edt(~sea) - nd.distance_transform_edt(sea)) * 0.5
h, w = sd.shape
xs = (np.arange(w) * 0.5 - 566 - xw(8784)) / (xw(8785) - xw(8784)) * 256 - 0.5
ys = (
    1
    - np.arcsinh(np.tan(np.deg2rad(67.9355 - (np.arange(h) * 0.5 - 560) * 6 / 111045)))
    / math.pi
) * 8192
height = (
    nd.map_coordinates(
        dem, np.meshgrid((ys - 3925) * 256 - 0.5, xs, indexing="ij"), order=1
    )
    / 6
)
# Enhance concavities and crests, preserving the original drainage and summit heights.
rng = np.random.default_rng(127)


def noise(n):
    t = nd.zoom(
        rng.standard_normal((h // n, w // n)), (h / (h // n), w / (w // n)), order=1
    )
    return t


sharp = height - nd.gaussian_filter(height, 7)
# Domain warp the coarse Terrarium terrain horizontally on steep faces only.
# Height-aware striation follows the local slope instead of the tile axes.
grad_z, grad_x = np.gradient(nd.gaussian_filter(height, 6))
slope = np.hypot(grad_x, grad_z)
mix = np.clip((height - 3) / 11, 0, 1) * np.clip(slope * 3, 0, 1)
v, u = np.mgrid[0:h, 0:w].astype("float32")
du = nd.gaussian_filter(noise(21), 4) * 4 + nd.gaussian_filter(noise(8), 2)
dv = nd.gaussian_filter(noise(23), 4) * 4 + nd.gaussian_filter(noise(8), 2)
scarp = nd.map_coordinates(
    nd.gaussian_filter(height, 2) + np.clip(sharp, -2, 2) * 0.57,
    [v + dv, u + du],
    order=1,
    mode="nearest",
)
# Gentle relief enhancement with a broad kernel avoids a terraced surface.
height += mix * (scarp - height)
ridge = height - nd.gaussian_filter(height, 14)
height += mix * np.clip(ridge, -2.2, 2.2) * 0.55
del u, v, du, dv, scarp, grad_z, grad_x
height = np.maximum(height, 0.57 + 0.11 * noise(14))
rd = raster(buffers([0.78, 0.64, 0.52, 0.38]), *grid) > 0
# Project a smoothed longitudinal grade across each roadway. Preserve open bridge spans.
center = raster(buffers([0.78, 0.64, 0.52, 0.38], -0.25), *grid) > 0
dist, idx = nd.distance_transform_edt(~center, return_indices=True)
grade = nd.gaussian_filter(height, 3)[tuple(idx)]
amount = nd.gaussian_filter(np.clip(1.8 - dist * 0.32, 0, 1), 1.2)
height += (grade - height) * amount
height = np.maximum(0.28, height * np.clip(0.23 + sd * 0.29, 0.18, 1))
height = np.minimum(height, 0.67 + np.maximum(sd - 0.5, 0) * 0.95)
height = np.where(sea, -np.minimum(1.0, -sd), height)
height = nd.gaussian_filter(height, 0.68)
height[rd] = np.maximum(0.49, height[rd])
# Ease terrain to bridge decks at abutments, with a tapered fill.
for b in bridges:
    for x, z in [b["line"][0], b["line"][-1]]:
        i, j = round((z + 560) * 2), round((x + 566) * 2)
        v = height[i - 8 : i + 9, j - 8 : j + 9]
        rr = np.hypot(*np.mgrid[-8:9, -8:9]) * 0.5
        y = max(0.7, np.median(v[rr < 1.75]))
        v += np.clip((3.1 - rr) * 0.58, 0, 1) * (y - v)
# Hold the surveyed inlets open underneath the narrow road decks.
for br in bridges:
    line = LineString(br["line"])
    if line.length < 1.5 or line.length > 8:
        continue
    x, z = line.interpolate(0.5, normalized=True).coords[0]
    a, b = line.coords[0]
    dx, dz = (x - a) * 2 / line.length, (z - b) * 2 / line.length
    j, i = round((x + 566) * 2), round((z + 560) * 2)
    v = height[i - 8 : i + 9, j - 8 : j + 9]
    gz, gx = np.mgrid[i - 8 : i + 9, j - 8 : j + 9] * 0.5
    across = (gx - 566 - x) * dx + (gz - 560 - z) * dz
    v[np.abs(across) < line.length * 0.32] = -0.47
lake = sh.union_all(layers["water:lake"], grid_size=0.02).buffer(0.08).buffer(-0.08)
for poly in parts(lake):
    if poly.area < 20:
        continue
    a = raster([poly], *grid) > 0
    if a.sum() < 3:
        continue
    level = np.percentile(height[a], 36)
    height[a] = max(level, 0.33)

field = layers["landuse:pitch"][0]
a = raster([field.buffer(0.35)], *grid) > 0
height[a] = np.median(height[a])
# Plane the reclaimed industrial quay.
quay = Polygon([(-26, 12), (-10, 9), (10, 4), (32, -6), (0, 24), (-20, 22)])
a = raster([quay], *grid) > 0
height[a] = 0.69
# Fill between the quay coping and the mapped wharf. Blend the inland edge.
face = Polygon(
    [(-19.6, 10.8), (-5, 3.96), (7, 4.84), (16, 0.09), (16, 3), (-5, 7), (-19, 13)]
)
height[raster([face], *grid) > 0] = 0.57
height[
    raster([Polygon([(0, 27.4), (44.4, -12.6), (43, -14), (-3, 25)])], *grid) > 0
] = 0.60
# Maintain a finer contact shadow along buildings and boulders.


# All transport and ground-cover boundaries are actual PSLG constraints.
# The positive and negative offsets fillet concave corners of the union.
# No erosion of an individual carriageway; fixed offset from each centreline.
def union(geos):
    return sh.union_all(geos, grid_size=0.001).buffer(0)


def fillet(g, r):
    return g.buffer(r, quad_segs=12).buffer(-r, quad_segs=12).simplify(0.005)


asphalt = union(buffers([0.78, 0.64, 0.52, 0.38]))
road = fillet(asphalt, 0.54)
# Preserve the inside of tight loops, where a full junction radius would
# close a small traffic island.
for poly in parts(asphalt):
    for ring in poly.interiors:
        gap = Polygon(ring)
        if gap.area > 1.25 and not gap.intersects(road.boundary):
            road = road.difference(gap.buffer(-0.18).buffer(0.18))


# Fit simplified rectangular masses into available sites, never pinch an
# offset road to get around an over-large bounding rectangle.
def fit_blocks():
    keepout = road.buffer(0.085)
    sh.prepare(keepout)
    result = [None] * len(houses)
    pads = [None] * len(houses)
    priority = sorted(range(len(houses)), key=lambda i: -houses[i].area)
    placed = []
    for idx in priority:
        h = houses[idx]
        rect = h.minimum_rotated_rectangle
        corners = np.asarray(rect.exterior.coords[:4])
        axes = np.diff(corners, axis=0)[:2]
        tangent = max(axes, key=np.linalg.norm)
        angle = math.atan2(tangent[1], tangent[0]) % math.pi
        center = corners.mean(axis=0)
        l, w = sorted(np.linalg.norm(axes, axis=1), reverse=True)
        l, w = min(11.2, max(0.77, l * 0.90)), min(7, max(0.68, w * 0.875))
        # Compensate for L-shapes whose full bounding box would swallow yards.
        fill = min(1, math.sqrt(h.area * 1.12 / (l * w)))
        l *= fill
        w *= fill
        local = [
            poly
            for c, r, poly in placed
            if math.dist(c, center) < r + math.hypot(l, w) * 0.5 + 1.6
        ]
        nearby = sh.union_all(local)
        sh.prepare(nearby)
        dx, dz = math.cos(angle), math.sin(angle)
        unit = np.array([[dx, dz], [-dz, dx]])
        corners = np.array([[1, 1], [1, -1], [-1, -1], [-1, 1]])
        best = None
        for r in [0, 0.16, 0.32, 0.48, 0.64, 0.8, 1.04, 1.3, 1.52, 1.75, 2.1]:
            if best and r > best[0]:
                break
            offsets = (
                np.array([[0.0, 0.0]])
                if r == 0
                else np.array(
                    [
                        [math.cos(k * math.pi / 8), math.sin(k * math.pi / 8)]
                        for k in range(16)
                    ]
                )
                * r
            )
            for scale in [1, 0.94, 0.87, 0.80, 0.72, 0.62]:
                cost = r + 1.6 * (1 - scale)
                if best and cost >= best[0]:
                    break
                shapes = sh.polygons(
                    (
                        (corners * [l * scale + 0.19, w * scale + 0.19]) @ unit * 0.5
                        + center
                    )[None, :, :]
                    + offsets[:, None, :]
                )
                ok = ~(sh.intersects(keepout, shapes) | sh.intersects(nearby, shapes))
                if ok.any():
                    j = np.argmax(ok)
                    best = (cost, center + offsets[j], scale, shapes[j])
                    break
        if best is None:
            raise ValueError(("No free pad", idx))
        cost, c, scale, envelope = best
        if cost > 1.22:
            print("offset", idx, c - center, scale)
        placed.append((c, math.hypot(l, w) / 2, envelope))
        pad = Polygon((corners * [l * scale, w * scale]) @ unit * 0.5 + c)
        pads[idx] = pad
        result[idx] = [round(float(n), 5) for n in [*c, l * scale, w * scale, angle]]
    print(
        "Fitted",
        len(pads),
        "blocks. Intersections with asphalt:",
        sum(road.intersects(pad) for pad in pads),
    )
    return result, pads


blocks, pads = fit_blocks()
if not simple:
    json.dump(
        dict(
            bounds=dict(minX=-566, maxX=566, minZ=-560, maxZ=466),
            bridges=bridges,
            walks=walks,
            piers=piers,
            blocks=blocks,
        ),
        open(out + "routes.json", "w"),
        separators=(",", ":"),
    )

trail = fillet(union(([] if simple else [road]) + buffers([0.24, 0.22])), 0.31)
edge = road.buffer(0.099, quad_segs=6).simplify(0.006)
tree = sh.STRtree([b for r in roads if r >= 0.36 for b in roads[r]])
for a in pads:
    if a.is_empty:
        continue
    b = tree.geometries[tree.nearest(a)]
    if 0.1 < a.distance(b) < 6.6:
        p, q = nearest_points(a, b)
        yard.append(LineString([p, q]).buffer(0.31 if a.area < 5 else 0.49))
    yard.append(a.buffer(0.17 if a.area < 7 else 0.38, join_style=1))
if simple:
    # Only the common quays and the large service yards survive at model scale.
    # Remove the verge constraint entirely, so paths meet asphalt directly.
    apron = fillet(union(yard[:5]), 0.84)
else:
    apron = fillet(union(yard + [field]), 0.22)
board = box(-566, -560, 566, 466)
# Clip in priority order, node all crossings before triangulation, share vertices.
# 0 heath, 1 asphalt, 2 footpath, 3 paving, 4 shoulder, 5 lake
regions = []
remaining = board
surfaces = [(1, road), (2, trail), (3, apron), (5, lake)]
if not simple:
    surfaces.insert(1, (4, edge))
for k, g in surfaces:
    g = sh.intersection(remaining, g, grid_size=0.001).buffer(0)
    regions.append((k, g))
    remaining = sh.difference(remaining, g, grid_size=0.001).buffer(0)
lines = sh.union_all(
    [board.boundary] + [g.boundary for _, g in regions], grid_size=0.001
)
lines = sh.union_all(sh.get_parts(sh.segmentize(lines, 1.0)), grid_size=0.001)
points, ids = sh.get_coordinates(sh.get_parts(lines), return_index=True)
# Retain steep ridges and the shore. Limit open-sea triangles and avoid duplicate
# vertices at tile borders. A millimetric lattice makes coincident boundaries exact.
z, x = np.mgrid[:h, :w]
dense = (sd > -1.6) & (sd <= 2.5)
town = (x > 820) & (x < 1740) & (z > 604) & (z < 1388)
keep = (
    dense
    | (
        (sd > -3)
        & (((x % 4 == 0) & (z % 4 == 0)) | (town & (x % 2 == 0) & (z % 2 == 0)))
    )
    | ((x % 18 == 0) & (z % 18 == 0))
)
# Break the Cartesian sampling grid on exposed mountain faces. Keep road,
# shore and tile-edge constraints exact and fixed across bakes.
coord = np.column_stack((x[keep] * 0.5 - 566, z[keep] * 0.5 - 560))
rugged = (
    (height[keep] > 4)
    & (np.abs(coord[:, 0]) < 565.0)
    & (np.abs(coord[:, 1]) < 465.0)
    & (~town[keep])
)
coord[rugged] += rng.uniform(-0.68, 0.68, (rugged.sum(), 2))
# Concentric samples fix the short contact falloff to the actual plinth.
ringpoints = sh.get_coordinates(
    [
        sh.segmentize(a.buffer(b, quad_segs=3).exterior, 0.56)
        for a in pads
        for b in (0.018, 0.31)
    ]
)
coord = np.vstack((coord, ringpoints))
p, idx = np.unique(
    np.rint(np.concatenate((points, coord)) * 1000).astype("i4"),
    axis=0,
    return_inverse=True,
)
idx = idx.flatten()[: len(ids)]
segments = np.column_stack((idx[:-1], idx[1:]))[
    (ids[:-1] == ids[1:]) & (idx[:-1] != idx[1:])
]
segments = np.unique(np.sort(segments, axis=1), axis=0)
assert np.linalg.norm(p[segments[:, 0]] - p[segments[:, 1]], axis=1).max() < 1003
print("Input", len(p), len(segments), flush=True)
mesh = triangle.triangulate(dict(vertices=p, segments=segments), "pQ")
v = mesh["vertices"] * 0.001
faces = mesh["triangles"][:, ::-1]
# Use the same terrain sample at every copy of a material boundary.
ix = (v[:, 0] + 566) * 2
iz = (v[:, 1] + 560) * 2
y = nd.map_coordinates(height, [iz, ix], order=1, mode="nearest")
shore = nd.map_coordinates(sd, [iz, ix], order=1, mode="nearest")
centers = v[faces].mean(axis=1)
kind = np.zeros(len(faces), dtype="u1")
for k, g in regions:
    sh.prepare(g)
    kind[sh.contains_xy(g, *centers.T)] = k
# Stabilise the transverse profile of each level bench by using its centreline grade.
# At variable-width junctions both sides share the same interpolated elevation.
from scipy.spatial import cKDTree

samples = sh.get_coordinates(
    [sh.segmentize(a, 0.12) for r in roads if r >= 0.38 for a in roads[r]]
)
tree = cKDTree(samples)
d, i = tree.query(v)
cx, cz = samples[i].T
target = nd.map_coordinates(
    nd.gaussian_filter(height, 1.5),
    [(cz + 560) * 2, (cx + 566) * 2],
    order=1,
    mode="nearest",
)
on_road = np.unique(faces[kind == 1])
target = np.maximum(0.48, target)
attenuation = np.clip((1.85 - d) / 0.81, 0, 1)
attenuation = attenuation**2 * (3 - 2 * attenuation)
attenuation[on_road] = 1
for b in bridges:
    for x0, z0 in [b["line"][0], b["line"][-1]]:
        attenuation *= np.clip(
            (np.hypot(v[:, 0] - x0, v[:, 1] - z0) - 0.92) / 1.2, 0, 1
        )
y += (target - y) * attenuation
y[on_road] = np.maximum(y[on_road], 0.36)
# Flatten each abutment across the entire carriageway *after* cutting
# the channel. Short spans share a common deck height. Preserve the gap.
for b in bridges:
    line = LineString(b["line"])
    for x0, z0 in [b["line"][0], b["line"][-1]]:
        d = np.hypot(v[:, 0] - x0, v[:, 1] - z0)
        level = 0.79 if line.length < 8 else max(0.67, float(np.median(y[d < 1.07])))
        blend = np.clip((4.0 - d) / 2.7, 0, 1)
        blend *= np.where(y < 0, 0, 1)
        y += (level - y) * blend**2 * (3 - 2 * blend)

# Sample flat work yards consistently at triangle boundaries.
y[sh.contains_xy(quay, *v.T)] = 0.69
# A nearest-centre sample alone produces a height step on the bisector
# of two joining streets. Blur irregular stations in the horizontal plane.
# Then project the remaining steep road faces towards a 15% max grade.
# Updating shared vertices also moves the abutting shoulder and yard edges.
tarmac = faces[kind == 1]
ids = np.unique(tarmac)
stations = cKDTree(v[ids])
distances, neighbors = stations.query(v[ids], k=36)
weights = np.exp(-0.5 * (distances / 0.76) ** 2)
weights /= weights.sum(axis=1, keepdims=True)
old = y.copy()
for _ in range(3):
    y[ids] = (y[ids][neighbors] * weights).sum(axis=1)
tri_xz = v[tarmac]
mats = np.linalg.inv(tri_xz[:, 1:] - tri_xz[:, :1])
# Use the midpoint of lower and upper grade envelopes before local
# projection. This propagates changes even past densely sampled corners.
distances, neighbors = stations.query(v[ids], k=180)
z0 = y[ids][neighbors]
y[ids] = 0.5 * (
    (z0 + 0.126 * distances).min(axis=1) + (z0 - 0.126 * distances).max(axis=1)
)


def project_grade():
    pending = np.arange(len(tarmac))
    for step in range(1250):
        if step % 20 == 0:
            pending = np.arange(len(tarmac))
        values = y[tarmac[pending]]
        slopes = np.einsum("nij,nj->ni", mats[pending], values[:, 1:] - values[:, :1])
        g = np.linalg.norm(slopes, axis=1)
        bad = g > 0.155
        if not bad.any():
            if len(pending) == len(tarmac):
                break
            pending = np.arange(len(tarmac))
            continue
        pending = pending[bad]
        # Nearest-point projection onto the active directional derivative bound.
        direction = slopes[bad] / g[bad, None]
        c = np.einsum("ni,nij->nj", direction, mats[pending])
        c = np.column_stack([-c.sum(axis=1), c])
        change = c * ((0.15 - g[bad]) / (c * c).sum(axis=1))[:, None]
        affected, rev = np.unique(tarmac[pending].flatten(), return_inverse=True)
        y[affected] += np.bincount(rev, change.flatten()) / np.bincount(rev)


project_grade()
# Fine strips at sharp turns can still be steep after face projection.
# Limit the grade on problem patches by locally relaxing the centre heights.
if simple:
    for _ in range(12):
        values = y[tarmac]
        grad = np.linalg.norm(
            np.einsum("nij,nj->ni", mats, values[:, 1:] - values[:, :1]), axis=1
        )
        centers = v[tarmac[grad > 0.18]].mean(axis=1)
        if not len(centers):
            break
        # Approximate a local plane from a 3-unit neighbourhood. Blend the
        # correction into adjoining streets with a smooth radial fall-off.
        for p0 in centers:
            hood = ids[stations.query_ball_point(p0, 3)]
            delta = v[hood] - p0
            matrix = np.column_stack([delta, np.ones(len(hood))])
            beta = np.linalg.lstsq(matrix, y[hood], rcond=None)[0]
            beta[:2] *= min(1, 0.11 / max(1.0e-8, np.linalg.norm(beta[:2])))
            patch = ids[stations.query_ball_point(p0, 6)]
            displacement = v[patch] - p0
            target = displacement @ beta[:2] + beta[2]
            weight = np.exp(-np.sum(displacement**2, axis=1) / 6)
            y[patch] += (target - y[patch]) * weight * 0.67

    project_grade()
values = y[tarmac]
g = np.linalg.norm(np.einsum("nij,nj->ni", mats, values[:, 1:] - values[:, :1]), axis=1)
print(
    "Peak asphalt grade",
    round(g.max(), 4),
    "95th percentile",
    round(np.percentile(g, 95), 4),
)
# Blend the road correction into the verge without closing the channel.
other = np.setdiff1d(np.unique(faces[(kind == 4) | (kind == 3) | (kind == 0)]), ids)
d, j = stations.query(v[other])
mask = (d < 1.15) & (y[other] > 0.05)
y[other[mask]] += (y - old)[ids[j[mask]]] * (1 - d[mask] / 1.15) ** 2

# A paved walk cannot protrude from a seawall as a triangular headland.
assert np.ptp(v[faces], axis=1).max() < 13
# Only render ground above or intersecting sea level.
active = y[faces].max(axis=1) > 0
faces = faces[active]
kind = kind[active]
# Vertex AO is derived from building clearances, not a surface decal.

occl = np.zeros(len(v))
ids, ds = sh.STRtree(pads).query_nearest(
    sh.points(v), max_distance=1.8, return_distance=True, all_matches=False
)
occl[ids[0]] = np.exp(-ds * 3.12)
# Sky occlusion in glacial hollows and at steep changes of grade.
relief = nd.map_coordinates(ridge, [iz, ix], order=1, mode="nearest")
occl = np.maximum(
    occl, np.clip(-relief * 0.31, 0, 0.67) * np.clip((y - 1) * 0.32, 0, 1)
)
# Duplicate only material seams. Identical XYZ on both sides, zero overdraw.
keys, ind = np.unique(
    faces + kind[:, None].astype(np.int64) * len(v), return_inverse=True
)
vid = keys % len(v)
xyz = np.column_stack([v[:, 0], y, v[:, 1]]).astype("<f4")[vid]
attr = np.column_stack(
    [
        keys // len(v),
        np.round(occl[vid] * 255),
        np.clip(128 + shore[vid] * 4, 0, 255),
        np.zeros(len(keys)),
    ]
).astype("u1")
tri = ind.reshape(-1, 3).astype("<u4")
assert np.isfinite(xyz).all() and (attr[tri][:, :, 0] == kind[:, None]).all()
# Verify all edges use the same endpoints on both sides of the split.
edges = np.sort(
    np.vstack((faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]])), axis=1
)
edges, counts = np.unique(edges, axis=0, return_counts=True)
assert max(counts) == 2
open_edges = edges[counts == 1]
unpaired = np.sum(
    (y[open_edges].max(axis=1) > 0)
    & (np.abs(v[open_edges][:, :, 0]).max(axis=1) < 565.99)
    & (v[open_edges][:, :, 1].max(axis=1) < 465.99)
    & (v[open_edges][:, :, 1].min(axis=1) > -559.99)
)
print("Unpaired interior edges", unpaired)
assert not unpaired
assert not any(road.intersects(a) for a in pads)
print("Ground mesh", len(xyz), len(tri), "by material", np.bincount(kind))


# Check perpendicular widths against the final material region. Intersections
# and end caps are exempt because the tangent fillets intentionally widen them.
def check_widths(radius, lines, area):
    boundaries = sh.STRtree([part for part in parts(area.boundary)])
    probes = []
    for line in lines:
        for d0 in np.arange(2.0, line.length - 2.0, 1.25):
            q = line.interpolate(d0)
            if not board.contains(q) or board.boundary.distance(q) < radius + 0.02:
                continue
            a, b = line.interpolate(d0 - 0.06), line.interpolate(d0 + 0.06)
            if a.distance(b) < 0.001:
                continue
            dx, dz = (b.x - a.x) / a.distance(b), (b.y - a.y) / a.distance(b)
            probes.extend(
                [
                    (q.x + dz * radius * sign, q.y - dx * radius * sign)
                    for sign in [-1, 1]
                ]
            )
    if not probes:
        return
    pts = sh.points(probes)
    ids, dists = boundaries.query_nearest(pts, return_distance=True, all_matches=False)
    err = np.empty(len(pts))
    err[ids[0]] = dists
    # No centreline sample should fall outside its own specified offset, even at a junction.
    inside = sh.contains_xy(area, *np.array(probes).T)
    if (~inside & (err > 0.01)).any():
        print("underwidth", np.array(probes)[~inside & (err > 0.01)][:12])
    print(
        "Half width, m",
        radius * 6,
        "edge samples",
        len(pts),
        "within 6cm",
        int((err < 0.01).sum()),
        "too narrow >6cm",
        int((~inside & (err > 0.01)).sum()),
    )
    assert not (~inside & (err > 0.01)).any()


for r in (0.78, 0.64, 0.52, 0.38):
    check_widths(r, roads[r], regions[0][1])
with gzip.GzipFile(
    out + ("ground-simple.bin" if simple else "ground.bin"),
    "wb",
    compresslevel=6,
    mtime=0,
) as f:
    for a in (np.array([len(xyz), len(tri)], "<u4"), xyz, attr, tri):
        f.write(a.tobytes())
# Only the water shader needs a shore-distance field.
if not simple:
    Image.fromarray(np.clip(128 + sd * 4, 0, 255).astype("u1")).save(out + "shore.png")
