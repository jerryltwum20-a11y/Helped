"""Animate one scene in Blender from the layers made by prep_layers.py and render it to an MP4.

Cut-out puppet animation: every character is a subdivided mesh with shape keys (lean left/right,
squash, stretch) driven by keyframed curves - breathing, sway, and a few squash-and-stretch
reaction hops timed across the shot. Thought bubbles pop in, bob and pulse. The background
drifts against a slow camera push-in for depth. Rendered with Cycles on the CPU (emission
shaders, so a few samples are enough), length taken from audio/long_timeline.json.

Usage: python3 animate_scene.py N [--fps 30] [--preview]
Output: blender/clips/scene_NNN.mp4
"""
import json, math, os, random, shutil, subprocess, sys
import bpy

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
s = int(sys.argv[1])
FPS = int(sys.argv[sys.argv.index("--fps") + 1]) if "--fps" in sys.argv else 24
PREVIEW = "--preview" in sys.argv
LAY = f"{ROOT}/blender/layers/scene_{s:03d}"
meta = json.load(open(f"{LAY}/layers.json"))
W, H = meta["size"]
starts = json.load(open(f"{ROOT}/audio/long_timeline.json"))["starts"]
dur = starts[s] - starts[s - 1]
N = round(dur * FPS)
U = 1 / 100  # pixels -> blender units
rng = random.Random(s * 7919)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.fps = FPS
sc.frame_start, sc.frame_end = 1, int(os.environ.get("MAXF", N))
RES = int(os.environ.get("RES", "1280"))
sc.render.resolution_x, sc.render.resolution_y = (960, 540) if PREVIEW else (RES, RES * 9 // 16)
sc.render.use_persistent_data = True
sc.render.engine = "CYCLES"
sc.cycles.device = "CPU"
sc.cycles.samples = int(os.environ.get("SAMPLES", "1"))
sc.cycles.use_denoising = False
sc.cycles.max_bounces = 0
sc.cycles.transparent_max_bounces = 16
sc.render.film_transparent = False
sc.view_settings.view_transform = "Standard"
sc.view_settings.look = "None"
sc.render.threads_mode = "AUTO"
world = bpy.data.worlds.new("w"); sc.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[1].default_value = 0


def px(x, y, z=0.0):
    """pixel coords (origin top-left) -> world coords (origin image centre, y up)"""
    return ((x - W / 2) * U, (H / 2 - y) * U, z)


def material(path, name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(path)
    tex.interpolation = "Cubic"
    tex.extension = "CLIP"
    em = nt.nodes.new("ShaderNodeEmission")
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(tex.outputs["Color"], em.inputs["Color"])
    nt.links.new(tex.outputs["Alpha"], mix.inputs["Fac"])
    nt.links.new(tr.outputs[0], mix.inputs[1])
    nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    m.blend_method = "BLEND" if hasattr(m, "blend_method") else None
    return m


def grid(name, box, z, path, nx=24, ny=24, margin=12):
    """Plane covering pixel box (plus margin), UV-mapped onto the full-frame layer image."""
    x0, y0, x1, y1 = box
    x0, y0 = max(0, x0 - margin), max(0, y0 - margin)
    x1, y1 = min(W, x1 + margin), min(H, y1 + margin)
    verts, faces, uvs = [], [], []
    for j in range(ny + 1):
        for i in range(nx + 1):
            x = x0 + (x1 - x0) * i / nx
            y = y0 + (y1 - y0) * j / ny
            verts.append(px(x, y, z))
    for j in range(ny):
        for i in range(nx):
            a = j * (nx + 1) + i
            faces.append((a, a + nx + 1, a + nx + 2, a + 1))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    uv = me.uv_layers.new()
    for poly in me.polygons:
        for li in poly.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv = (v.x / U / W + 0.5, v.y / U / H + 0.5)
    ob = bpy.data.objects.new(name, me)
    sc.collection.objects.link(ob)
    me.materials.append(material(path, name))
    return ob, (x0, y0, x1, y1)


def key(ob, path, frame, value, index=-1):
    target = ob
    if path.startswith("sk:"):
        target = ob.data.shape_keys.key_blocks[path[3:]]
        target.value = value
        target.keyframe_insert("value", frame=frame)
        return
    setattr(target, path, value) if index < 0 else getattr(target, path).__setitem__(index, value)
    target.keyframe_insert(path, frame=frame, index=index)


# ---------- camera: slow push-in ----------
cam_data = bpy.data.cameras.new("cam")
cam_data.type = "ORTHO"
cam = bpy.data.objects.new("cam", cam_data)
sc.collection.objects.link(cam)
sc.camera = cam
cam.location = (0, 0, 10)
zoom0, zoom1 = 1.03, 1.03 + min(0.06, 0.008 * dur)
fit = W * U  # ortho_scale covering the full width (16:9 source ~= 16:9 output)
drift = rng.choice([-1, 1]) * 0.012 * W * U
for f, zf, dx in ((1, zoom0, 0), (N, zoom1, drift)):
    cam_data.ortho_scale = fit / zf
    cam_data.keyframe_insert("ortho_scale", frame=f)
    cam.location.x = dx * 0.5
    cam.keyframe_insert("location", frame=f, index=0)

# ---------- background (parallax: drifts slower/opposite to the camera) ----------
bg, _ = grid("bg", (0, 0, W, H), 0.0, f"{LAY}/bg.png", nx=1, ny=1, margin=0)
bg.scale = (1.04, 1.04, 1)
for f, dx in ((1, 0), (N, -drift * 0.4)):
    bg.location.x = dx
    bg.keyframe_insert("location", frame=f, index=0)


# ---------- characters ----------
def add_char(i, layer):
    ob, (x0, y0, x1, y1) = grid(f"char{i}", layer["box"], 0.5 + 0.05 * i, f"{LAY}/{layer['file']}")
    # pivot at the bottom-centre of the figure
    bx, by, _ = px((x0 + x1) / 2, y1)
    me = ob.data
    for v in me.vertices:
        v.co.x -= bx; v.co.y -= by
    ob.location = (bx, by, 0)
    h = (y1 - y0) * U
    w = (x1 - x0) * U
    ob.shape_key_add(name="Basis")
    for name in ("leanL", "leanR", "squash", "stretch", "nod"):
        k = ob.shape_key_add(name=name, from_mix=False)
        for v, kv in zip(me.vertices, k.data):
            t = max(0.0, v.co.y / h)          # 0 at feet, 1 at top of head
            x, y = v.co.x, v.co.y
            if name == "leanL":   kv.co.x = x - 0.07 * h * t * t
            if name == "leanR":   kv.co.x = x + 0.07 * h * t * t
            if name == "squash":  kv.co.y = y * 0.90; kv.co.x = x * (1 + 0.08 * t)
            if name == "stretch": kv.co.y = y * 1.08; kv.co.x = x * (1 - 0.05 * t)
            if name == "nod":
                u = max(0.0, (t - 0.5) / 0.5)
                kv.co.y = y - 0.035 * h * u * u
                kv.co.x = x + 0.012 * h * u
    return ob, h


def animate_char(ob, h, idx, nchars):
    phase = rng.random() * 6.28
    breath = 0.38 + rng.random() * 0.15       # Hz
    sway = 0.22 + rng.random() * 0.12
    big = 1.0 if nchars <= 2 else 0.75
    # continuous motion sampled every 3 frames
    for f in range(1, N + 1, 3):
        t = f / FPS
        lean = 0.45 * big * math.sin(2 * math.pi * sway * t + phase)
        key(ob, "sk:leanL", f, max(0, -lean))
        key(ob, "sk:leanR", f, max(0, lean))
        key(ob, "sk:stretch", f, 0.18 + 0.18 * math.sin(2 * math.pi * breath * t + phase))
        key(ob, "sk:nod", f, 0.25 + 0.25 * math.sin(2 * math.pi * breath * 0.5 * t + phase * 2))
        key(ob, "sk:squash", f, 0.0)
    # reaction hops: anticipation squash -> stretch + jump -> overshoot -> settle
    nhops = max(1, min(3, int(dur / 3.5)))
    times = sorted(rng.uniform(0.15, 0.8) * N for _ in range(nhops))
    times = [tt + idx * 0.12 * FPS for tt in times]  # stagger characters
    y_rest = ob.location.y
    key(ob, "location", 1, y_rest, 1)
    hop = 0.035 * h * big
    for tt in times:
        f0 = int(tt)
        if f0 + 22 >= N:
            continue
        for df, sq, st, dy in ((0, 0, 0.2, 0), (4, 1.0, 0, 0), (8, 0, 1.0, hop), (13, 0.35, 0.2, hop * 0.15),
                               (17, 0, 0.45, 0), (22, 0.1, 0.2, 0)):
            key(ob, "sk:squash", f0 + df, sq)
            key(ob, "sk:stretch", f0 + df, st)
            key(ob, "location", f0 + df, y_rest + dy, 1)
    key(ob, "location", N, y_rest, 1)


def animate_bubble(ob, box):
    x0, y0, x1, y1 = box
    # pivot at bubble centre
    cx, cy, _ = px((x0 + x1) / 2, (y0 + y1) / 2)
    for v in ob.data.vertices:
        v.co.x -= cx; v.co.y -= cy
    ob.location = (cx, cy, 0)
    phase = rng.random() * 6.28
    pop = [(1, 0.0), (5, 1.12), (9, 0.95), (13, 1.0)] if N > 30 else [(1, 1.0)]
    for f, sv in pop:
        ob.scale = (sv, sv, 1); ob.keyframe_insert("scale", frame=f)
    for f in range(15, N + 1, 4):
        t = f / FPS
        sv = 1 + 0.025 * math.sin(2 * math.pi * 0.7 * t + phase)
        ob.scale = (sv, sv, 1); ob.keyframe_insert("scale", frame=f)
        ob.location.y = cy + 0.012 * H * U * math.sin(2 * math.pi * 0.45 * t + phase)
        ob.keyframe_insert("location", frame=f, index=1)
        ob.rotation_euler.z = 0.02 * math.sin(2 * math.pi * 0.3 * t + phase)
        ob.keyframe_insert("rotation_euler", frame=f, index=2)


chars = [l for l in meta["layers"] if l["kind"] == "char"]
bubbles = [l for l in meta["layers"] if l["kind"] == "bubble"]
for i, l in enumerate(chars):
    ob, h = add_char(i, l)
    animate_char(ob, h, i, len(chars))
for i, l in enumerate(bubbles):
    ob, box = grid(f"bubble{i}", l["box"], 1.5 + 0.05 * i, f"{LAY}/{l['file']}", nx=2, ny=2)
    animate_bubble(ob, box)

for ob in bpy.data.objects:
    if ob.animation_data and ob.animation_data.action:
        pass
# smooth interpolation everywhere
for act in bpy.data.actions:
    try:
        curves = act.fcurves
    except AttributeError:  # Blender 5 layered actions
        curves = [fc for layer in act.layers for strip in layer.strips for bag in strip.channelbags for fc in bag.fcurves]
    for fc in curves:
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"

# ---------- render ----------
frames = f"{ROOT}/blender/frames/scene_{s:03d}"
shutil.rmtree(frames, ignore_errors=True)
os.makedirs(frames)
sc.render.image_settings.file_format = "PNG"
sc.render.filepath = f"{frames}/f_"
bpy.ops.render.render(animation=True)
os.makedirs(f"{ROOT}/blender/clips", exist_ok=True)
out = f"{ROOT}/blender/clips/scene_{s:03d}{'_preview' if PREVIEW else ''}.mp4"
subprocess.run(["ffmpeg", "-y", "-v", "error", "-framerate", str(FPS), "-start_number", "1", "-i", f"{frames}/f_%04d.png",
                "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", out], check=True)
shutil.rmtree(frames, ignore_errors=True)
print("wrote", out, N, "frames")
