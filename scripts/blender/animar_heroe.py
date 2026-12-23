# animar_heroe.py: los clips de pelea del heroe, hechos por codigo sobre el esqueleto
# de heroe-anim.glb. Escribe un GLB con los huesos y los movimientos, sin la malla de
# Tripo: la pagina lo suma a los clips del heroe (Idle, Walk, Run) por el nombre de
# los huesos. El original no se toca.
#
#   blender.exe -b --python-exit-code 1 --python animar_heroe.py -- <heroe-anim.glb>
#       <salida.glb> [--hojas <carpeta>] [--clips Slash,Thrust] [--cuadros 8]
#
# Los movimientos (poses clave) estan en golpes_heroe.py, al lado de este archivo.
#
# Ejes del personaje, como en three.js: x = su izquierda, y = arriba, z = adelante. En
# Blender el heroe mira hacia -Y: (x, y, z) es (x, -z, y). Medidas del modelo sin
# escalar (1,70 m de alto). El arma va en la mano IZQUIERDA y el lado izquierdo va
# adelante, como en su Idle.
import bpy, sys, os, math, json
from mathutils import Vector, Quaternion, Matrix

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import golpes_heroe as G  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1:]
# Absolutas: Blender toma las relativas desde la raiz del disco.
SRC, DST = os.path.abspath(args[0]), os.path.abspath(args[1])


def opcion(nombre, defecto=None):
    return args[args.index(nombre) + 1] if nombre in args else defecto


HOJAS = opcion("--hojas") and os.path.abspath(opcion("--hojas"))
SOLO = [c for c in (opcion("--clips", "") or "").split(",") if c]
CUADROS = int(opcion("--cuadros", "8"))
FPS = 30
assert SRC.lower() != DST.lower(), "nunca pisar el original"
os.makedirs(os.path.dirname(DST), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.fps = FPS
bpy.ops.import_scene.gltf(filepath=SRC)
arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
malla = [o for o in bpy.data.objects if o.type == 'MESH' and o.parent == arm][0]
for o in list(bpy.data.objects):
    if o not in (arm, malla):
        bpy.data.objects.remove(o)
ESC = arm.scale.x  # el esqueleto viene en centimetros

ARRIBA, IZQ, ADEL = Vector((0, 0, 1)), Vector((1, 0, 0)), Vector((0, -1, 0))


def V(p):
    # de los ejes del personaje (izquierda, arriba, adelante) a los de Blender
    return Vector((p[0], -p[2], p[1]))


def euler(yaw, pitch, roll=0.0):
    # yaw +: gira a su izquierda. pitch +: se inclina adelante. roll +: a su derecha.
    r = math.radians
    return Quaternion(ARRIBA, r(yaw)) @ Quaternion(IZQ, r(pitch)) @ Quaternion(ADEL, r(roll))


def base(x, y, z):
    m = Matrix((x, y, z)).transposed()
    return m.to_quaternion()


# ---------- el esqueleto ----------
# Las traslaciones de Idle, Walk y Run son constantes y un poco distintas a las de la
# pose de reposo: se resuelve con las de Idle, que son las que quedan en la pagina.
idle = [a for a in bpy.data.actions if a.name.startswith("Idle")][0]
if arm.animation_data is None:
    arm.animation_data_create()
for tr in list(arm.animation_data.nla_tracks):
    arm.animation_data.nla_tracks.remove(tr)
arm.animation_data.action = idle
sc.frame_set(1)
bpy.context.view_layer.update()
HUESOS = [b.name for b in arm.data.bones]
PADRE = {b.name: b.parent.name if b.parent else None for b in arm.data.bones}
RQ = {b.name: b.matrix_local.to_quaternion() for b in arm.data.bones}
RH = {b.name: b.head_local * ESC for b in arm.data.bones}
SUMA = {b.name: b.location.copy() * ESC for b in arm.pose.bones}
SUMA["Hips"] = Vector((0, 0, 0))
IDLE_Q = {b.name: b.rotation_quaternion.copy() for b in arm.pose.bones}
IDLE_CAB = {b.name: (arm.matrix_world @ b.head).copy() for b in arm.pose.bones}
# el desplazamiento de cada hueso en los ejes del padre
REL = {}
for b in HUESOS:
    p = PADRE[b]
    if p:
        REL[b] = RQ[p].inverted() @ (RH[b] - RH[p]) + (RQ[p].inverted() @ RQ[b]) @ SUMA[b]
arm.animation_data.action = None
for b in arm.pose.bones:
    b.matrix_basis = Matrix()
    b.rotation_mode = 'QUATERNION'

# El soporte del arma: los mismos ejes que hangHands en tripo-gente.js (+y hacia el
# codo, +z al frente, medidos en la pose de reposo), colgado de LeftHand. La pagina lo
# llama Arma y los clips lo giran.
SOPORTE = {}
for lado in ("Left", "Right"):
    up = (RH[lado + "ForeArm"] - RH[lado + "Hand"]).normalized()
    front = (ADEL - up * ADEL.dot(up)).normalized()
    SOPORTE[lado] = base(up.cross(front), up, front)
PALMA = 1.3  # del codo a la palma, en largos de antebrazo

bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones.new("Arma")
eb.parent = arm.data.edit_bones["LeftHand"]
eb.use_connect = False
eb.head = (0, 0, 0)
eb.tail = (0, 10, 0)
m = SOPORTE["Left"].to_matrix().to_4x4()
m.translation = RH["LeftForeArm"].lerp(RH["LeftHand"], PALMA) / ESC
eb.matrix = m
eb.use_deform = True
bpy.ops.object.mode_set(mode='OBJECT')
arm.pose.bones["Arma"].rotation_mode = 'QUATERNION'
_a = arm.data.bones["Arma"]
print("ARMA reposo", tuple(round(c, 4) for c in (RQ["LeftHand"].inverted() @ _a.matrix_local.to_quaternion())))
RQ["Arma"] = _a.matrix_local.to_quaternion()
PADRE["Arma"] = "LeftHand"
ORDEN = HUESOS + ["Arma"]


# ---------- de una pose a los huesos ----------
AVISOS = {}
GIRO = {}
TOPE = math.radians(100)


def avisar(clip, t, texto, valor):
    k = (clip, texto)
    if k not in AVISOS or abs(valor) > abs(AVISOS[k][1]):
        AVISOS[k] = (t, valor)


def dos_huesos(desde, hasta, l1, l2, polo):
    # el codo o la rodilla, hacia `polo`. Devuelve los dos segmentos y cuanto falto.
    v = hasta - desde
    d = v.length
    largo = max(abs(l1 - l2) + 1e-4, min(d, (l1 + l2) * 0.998))
    u = v.normalized()
    n = polo - u * polo.dot(u)
    n = n.normalized() if n.length > 1e-5 else u.orthogonal().normalized()
    a = (l1 * l1 + largo * largo - l2 * l2) / (2 * l1 * largo)
    a = math.acos(max(-1, min(1, a)))
    codo = desde + u * (l1 * math.cos(a)) + n * (l1 * math.sin(a))
    fin = desde + u * largo
    # la bisagra: perpendicular al plano del brazo o de la pierna, aunque se pliegue
    return (codo - desde).normalized(), (fin - codo).normalized(), u.cross(n), d - (l1 + l2)


def marco(dirección, bisagra):
    y = dirección.normalized()
    x = (bisagra - y * bisagra.dot(y)).normalized()
    return base(x, y, x.cross(y))


def resolver(p, clip="", t=0.0):
    """Los giros globales (en el espacio del esqueleto) de cada hueso para la pose p."""
    R, C = {}, {}  # giro global y cabeza de cada hueso

    def cabeza(b):
        q = PADRE[b]
        return C[q] + R[q] @ REL[b]

    qh = euler(*p["cadera_g"])
    qp = euler(*p["pecho"])
    qc = euler(*p["cabeza"])
    C["Hips"] = RH["Hips"] + V(p["cadera"])
    R["Hips"] = qh @ RQ["Hips"]
    for b, k in (("Spine02", 0.33), ("Spine01", 0.7), ("Spine", 1.0)):
        C[b] = cabeza(b)
        R[b] = qh.slerp(qp, k) @ RQ[b]
    for b, k in (("neck", 0.5), ("Head", 1.0), ("head_end", 1.0), ("headfront", 1.0)):
        C[b] = cabeza(b)
        R[b] = qp.slerp(qc, k) @ RQ[b]

    # las piernas: la punta del pie manda, el tobillo sale de ella
    for lado, k in (("Left", "pieI"), ("Right", "pieD")):
        x, z, yaw, alto, talon = p[k]
        up, leg, foot, toe = (lado + s for s in ("UpLeg", "Leg", "Foot", "ToeBase"))
        C[up] = cabeza(up)
        r = RH[toe] - RH[foot]
        reposo = math.degrees(math.atan2(r.dot(IZQ), r.dot(ADEL)))
        giro = Quaternion(ARRIBA, math.radians(yaw - reposo))
        rumbo = Quaternion(ARRIBA, math.radians(yaw)) @ ADEL
        eje = Quaternion(ARRIBA, math.radians(yaw)) @ IZQ
        q_pie = Quaternion(eje, math.radians(talon)) @ giro
        punta = V((x, 0.03 + alto, z))
        # el largo del pie, con la traslacion de Idle
        pie = (RQ[foot] @ REL[toe])
        tobillo = punta - q_pie @ pie
        l1, l2 = REL[leg].length, REL[foot].length
        polo = (rumbo * 1.0 + (qh @ ADEL) * 0.6 + ARRIBA * 0.15)
        d1, d2, eje_r, falta = dos_huesos(C[up], tobillo, l1, l2, polo)
        if falta > 0.004:
            avisar(clip, t, "pierna corta " + lado, falta)
        for b, d, hijo in ((up, d1, leg), (leg, d2, foot)):
            d0 = (RQ[b] @ REL[hijo]).normalized()
            h0 = d0.cross(ADEL)
            R[b] = marco(d, eje_r) @ marco(d0, h0).inverted() @ RQ[b]
            C[hijo] = C[b] + R[b] @ REL[hijo]
        R[foot] = q_pie @ RQ[foot]
        C[toe] = C[foot] + R[foot] @ REL[toe]
        doblar = max(0.0, talon) if alto < 0.02 else talon * 0.4
        R[toe] = Quaternion(eje, math.radians(-doblar)) @ q_pie @ RQ[toe]

    # los brazos
    W = V(p["arma"]).normalized()
    palma_i = None
    for lado, k in (("Left", "manoI"), ("Right", "manoD")):
        sh, ar, fo, ha = (lado + s for s in ("Shoulder", "Arm", "ForeArm", "Hand"))
        s = 1 if lado == "Left" else -1
        giro_marco = qp if p.get("marco", "pecho") == "pecho" else Quaternion()
        polo = giro_marco @ V(p["codoI" if s == 1 else "codoD"])
        l1, l2 = REL[fo].length, REL[ha].length
        C[sh] = cabeza(sh)
        R[sh] = qp @ RQ[sh]
        C[ar] = cabeza(ar)
        asta = p.get("asta") if lado == "Right" else None
        if asta is not None and asta[1] > 0:
            # la mano derecha agarra el asta (o la cuerda) a asta[0] m de la izquierda
            en_asta = palma_i + W * asta[0] + V((asta[2], asta[3], asta[4]))
            libre = C["Spine"] + giro_marco @ V(p[k])
            blanco = libre.lerp(en_asta, asta[1])
            # el blanco es la palma: la muneca queda antes
            haciaS = (C[ar] - blanco).normalized()
            blanco = blanco + haciaS * (l2 * (PALMA - 1)) * asta[1]
        else:
            blanco = C["Spine"] + giro_marco @ V(p[k])
        # la clavicula acompana un cuarto del camino del brazo
        d0 = qp @ (RQ[ar] @ REL[fo]).normalized()
        hacia = (blanco - C[ar]).normalized()
        q = d0.rotation_difference(hacia)
        ang = min(q.angle * 0.24, math.radians(24))
        R[sh] = Quaternion(q.axis, ang) @ qp @ RQ[sh] if q.angle > 1e-4 else R[sh]
        C[ar] = C[sh] + R[sh] @ REL[ar]
        d1, d2, eje_c, falta = dos_huesos(C[ar], blanco, l1, l2, polo)
        if falta > 0.012:
            avisar(clip, t, "brazo corto " + lado, falta)
        bis = -eje_c
        for b, d, hijo in ((ar, d1, fo), (fo, d2, ha)):
            r0 = (RQ[b] @ REL[hijo]).normalized()
            R[b] = marco(d, bis) @ marco(r0, r0.cross(ADEL)).inverted() @ RQ[b]
            C[hijo] = C[b] + R[b] @ REL[hijo]
        # el giro de la muneca: el pulgar (z del soporte) hacia donde va el arma
        y = -d2
        neutro = (bis.normalized().cross(d2)).normalized()
        if lado == "Left" or (asta is not None and asta[1] > 0.5):
            pista = V(p["pulgar"]) if p.get("pulgar") else neutro
            ref = W if p["tipo"] != "arco" or lado == "Right" else V(p["pulgar"])
            z = ref - y * ref.dot(y)
            otra = pista - y * pista.dot(y)
            k = max(0.0, min(1.0, (z.length - 0.2) / 0.4))
            # la lanza y la ballesta apuntan: el pulgar va donde dice la pose
            k = 0.0 if p['tipo'] in ('lanza', 'ballesta') else k * k * (3 - 2 * k)
            z = (z.normalized() * k + otra.normalized() * (1 - k)).normalized()
        else:
            tw = math.radians(p.get("palmaD", 0)) * s
            z = Quaternion(y, tw) @ neutro
        giro = math.atan2(neutro.cross(z).dot(d2), neutro.dot(z))
        antes = GIRO.get(lado, 0.0)
        while giro - antes > math.pi:
            giro -= 2 * math.pi
        while giro - antes < -math.pi:
            giro += 2 * math.pi
        GIRO[lado] = giro
        if abs(giro) > TOPE:
            avisar(clip, t, "muneca torcida " + lado, math.degrees(giro))
            # pasado el tope, el arma gira en la palma y no la muneca
            giro = math.copysign(TOPE, giro)
        z = Quaternion(d2, giro) @ neutro
        x = y.cross(z).normalized()
        theta = G.AGARRE[p["tipo"]]
        dm = 0.0
        if lado == "Left" and p["tipo"] != "arco":
            alfa = math.atan2(W.dot(z), W.dot(y))
            resto = (alfa - theta + math.pi) % (2 * math.pi) - math.pi
            dm = max(-0.6, min(0.6, resto * 0.75))
        q_sop = Quaternion(x, dm) @ base(x, y, z)
        R[fo] = Quaternion(d2, giro * 0.5) @ R[fo]
        R[ha] = q_sop @ SOPORTE[lado].inverted() @ RQ[ha]
        if lado == "Left":
            palma_i = C[fo] + d2 * (l2 * PALMA)
            if p["tipo"] == "arco":
                fl = V(p["flecha"])
                xw = W.cross(fl).normalized()
                q_arma = base(xw, W, xw.cross(W))
            else:
                # la ballesta va siempre derecha: los brazos no giran con la muneca
                xw = V(p["pulgar"]).cross(W) if p["tipo"] == "ballesta" else x - W * x.dot(W)
                xw.normalize()
                q_arma = base(xw, W, xw.cross(W)) @ Quaternion((1, 0, 0), -theta)
            R["Arma"] = q_arma
            C["Arma"] = palma_i
    return R, C


# ---------- las curvas ----------
def tangentes(ts, vs, secos):
    # PCHIP: pasa por las claves sin pasarse. En una clave `seca` (el impacto) llega
    # con velocidad y sale frenado.
    n = len(ts)
    s = [(vs[i + 1] - vs[i]) / (ts[i + 1] - ts[i]) for i in range(n - 1)]
    ent, sal = [0.0] * n, [0.0] * n
    for i in range(1, n - 1):
        if s[i - 1] * s[i] > 0:
            h0, h1 = ts[i] - ts[i - 1], ts[i + 1] - ts[i]
            w1, w2 = 2 * h1 + h0, h1 + 2 * h0
            ent[i] = sal[i] = (w1 + w2) / (w1 / s[i - 1] + w2 / s[i])
        if secos[i]:
            ent[i], sal[i] = s[i - 1] * 1.2, s[i] * 0.25
    return ent, sal


def curva(ts, vs, secos, ciclo):
    if ciclo:
        # un periodo antes y uno despues: la costura queda continua
        T = ts[-1] - ts[0]
        n = len(ts) - 1
        ts2 = [t - T for t in ts[:n]] + ts[:n] + [t + T for t in ts]
        vs2 = vs[:n] + vs[:n] + vs
        se2 = secos[:n] + secos[:n] + secos
        return curva(ts2, vs2, se2, False)
    ent, sal = tangentes(ts, vs, secos)

    def f(t):
        if t <= ts[0]:
            return vs[0]
        if t >= ts[-1]:
            return vs[-1]
        i = max(j for j in range(len(ts) - 1) if ts[j] <= t)
        h = ts[i + 1] - ts[i]
        u = (t - ts[i]) / h
        u2, u3 = u * u, u * u * u
        return ((2 * u3 - 3 * u2 + 1) * vs[i] + (u3 - 2 * u2 + u) * h * sal[i]
                + (-2 * u3 + 3 * u2) * vs[i + 1] + (u3 - u2) * h * ent[i + 1])
    return f


FIJOS = ("tipo", "marco")


def muestrear(clip):
    """Una funcion t -> pose, con cada canal interpolado y un poco de solape."""
    claves = clip["claves"]
    ts = [k[0] for k in claves]
    poses = [k[1] for k in claves]
    secos = [len(k) > 2 and k[2] == "seco" for k in claves]
    canales = {}
    for c in poses[0]:
        if c in FIJOS or poses[0][c] is None:
            continue
        for i in range(len(poses[0][c])):
            canales[(c, i)] = curva(ts, [float(p[c][i]) for p in poses], secos, clip.get("ciclo"))
    # el cuerpo va primero y el arma un poco despues; en la clave seca coinciden
    solape = {"cadera": 0.025, "cadera_g": 0.03, "pecho": 0.018}

    def f(t):
        out = {c: poses[0][c] for c in poses[0] if c in FIJOS or poses[0][c] is None}
        for c in poses[0]:
            if c in out:
                continue
            tt = t + solape.get(c, 0) if not clip.get("ciclo") else t
            out[c] = tuple(canales[(c, i)](tt) for i in range(len(poses[0][c])))
        return out
    return f


# ---------- a Blender ----------
def grabar(nombre, clip):
    act = bpy.data.actions.new(nombre)
    salto = (0, '', 0)
    arm.animation_data.action = act
    T = clip["claves"][-1][0]
    n = max(2, round(T * FPS)) + 1
    f = muestrear(clip)
    previo = {}
    GIRO.clear()
    filas = {b: [] for b in ORDEN}
    caderas = []
    rastro = []
    for i in range(n):
        t = T * i / (n - 1)
        p = f(t)
        R, C = resolver(p, nombre, t)
        for b in ORDEN:
            pd = PADRE[b]
            if pd:
                rel = RQ[pd].inverted() @ RQ[b]
                q = rel.inverted() @ R[pd].inverted() @ R[b]
            else:
                q = RQ[b].inverted() @ R[b]
            q.normalize()
            if b in previo and previo[b].dot(q) < 0:
                q.negate()
            if b in previo:
                a = math.degrees(previo[b].rotation_difference(q).angle)
                a = min(a, 360 - a)
                salto = max(salto, (a, b, t))
            previo[b] = q.copy()
            filas[b].append(q)
        caderas.append(RQ["Hips"].inverted() @ (C["Hips"] - RH["Hips"]) / ESC)
        rastro.append((t, C["LeftHand"].copy(), C["Arma"] + V(p["arma"]).normalized() * G.LARGO[p["tipo"]]))
    cuadro = [1 + i * (T * FPS) / (n - 1) for i in range(n)]
    for b in ORDEN:
        for k in range(4):
            fc = act.fcurves.new('pose.bones["%s"].rotation_quaternion' % b, index=k, action_group=b)
            fc.keyframe_points.add(n)
            for i in range(n):
                fc.keyframe_points[i].co = (cuadro[i], filas[b][i][k])
                fc.keyframe_points[i].interpolation = 'LINEAR'
    for k in range(3):
        fc = act.fcurves.new('pose.bones["Hips"].location', index=k, action_group="Hips")
        fc.keyframe_points.add(n)
        for i in range(n):
            fc.keyframe_points[i].co = (cuadro[i], caderas[i][k])
            fc.keyframe_points[i].interpolation = 'LINEAR'
    print('SALTO %-14s %3.0f grados en %s t=%.2f' % (nombre, *salto))
    # la velocidad de la punta en el golpe, para ver si el impacto tiene fuerza
    if clip.get("golpe"):
        vel = [((rastro[i][2] - rastro[i - 1][2]).length / (rastro[i][0] - rastro[i - 1][0]), rastro[i][0]) for i in range(1, n)]
        mx = max(vel)
        print("PUNTA %-12s max %.1f m/s en t=%.2f (golpe en %.2f)" % (nombre, mx[0], mx[1], clip["golpe"]))
    return act


for a in list(bpy.data.actions):
    bpy.data.actions.remove(a)
if arm.animation_data is None:
    arm.animation_data_create()
CLIPS = {n: c for n, c in G.CLIPS.items() if not SOLO or n in SOLO}
hechos = {n: grabar(n, c) for n, c in CLIPS.items()}
for (clip, texto), (t, v) in sorted(AVISOS.items()):
    print("AVISO %-12s %-24s peor %.3f en t=%.2f" % (clip, texto, v, t))

# ---------- las hojas de contacto ----------
if HOJAS:
    import numpy as np
    os.makedirs(HOJAS, exist_ok=True)
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'STUDIO'
    sc.display.shading.color_type = 'TEXTURE'
    sc.display.shading.show_shadows = False
    sc.display.shading.show_cavity = True
    TAM = 230
    sc.render.resolution_x = sc.render.resolution_y = TAM
    sc.world = bpy.data.worlds.new("w")
    sc.world.color = (0.62, 0.68, 0.74)
    sc.view_settings.view_transform = 'Standard'
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=12, y_subdivisions=12, size=3.6, location=(0, 0, 0))
    piso = bpy.context.object
    mp = bpy.data.materials.new("piso")
    mp.diffuse_color = (0.42, 0.5, 0.36, 1)
    piso.data.materials.append(mp)

    def pieza(tipo):
        # un arma de prueba, parada sobre +y con el agarre en el origen
        o = bpy.data.objects.new("arma_" + tipo, None)
        sc.collection.objects.link(o)
        partes = G.PRUEBA[tipo]
        for (cx, cy, cz, sx, sy, sz, col) in partes:
            bpy.ops.mesh.primitive_cube_add(size=1)
            c = bpy.context.object
            c.scale = (sx, sy, sz)
            c.location = (cx, cy, cz)
            c.parent = o
            mm = bpy.data.materials.new("m")
            mm.diffuse_color = col
            c.data.materials.append(mm)
        o.parent = arm
        o.parent_type = 'BONE'
        o.parent_bone = "Arma"
        largo = arm.data.bones["Arma"].length
        o.matrix_parent_inverse = Matrix.Translation((0, -largo, 0))
        o.scale = (1 / ESC,) * 3
        o.rotation_euler = (G.AGARRE[tipo], 0, 0)
        return o

    armas = {}
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 2.9
    # adelante es -Y; "juego" es la camara del juego, detras y arriba
    VISTAS = [("tres_cuartos", (0.8, -1, 0.35)), ("lado", (1, 0, 0.06)), ("juego", (0.35, 1, 0.62))]
    centro = Vector((0, -0.18, 0.88))
    tmp = os.path.join(HOJAS, "_tmp_%d.png" % os.getpid())
    for nombre, act in hechos.items():
        clip = CLIPS[nombre]
        tipo = clip["claves"][0][1]["tipo"]
        if tipo not in armas:
            armas[tipo] = pieza(tipo)
        for k, o in armas.items():
            for h in o.children:
                h.hide_render = k != tipo
        arm.animation_data.action = act
        f0, f1 = act.frame_range
        n = clip.get("cuadros", CUADROS)
        marcas = [f0 + (f1 - f0) * i / (n - 1) for i in range(n)]
        if clip.get("golpe"):
            g = 1 + clip["golpe"] * FPS
            j = min(range(n), key=lambda i: abs(marcas[i] - g))
            marcas[j] = g
        filas = []
        for _, d in VISTAS:
            d = Vector(d).normalized()
            cam.location = centro + d * 6
            cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
            fila = []
            for fr in marcas:
                sc.frame_set(int(fr), subframe=fr - int(fr))
                sc.render.filepath = tmp
                bpy.ops.render.render(write_still=True)
                im = bpy.data.images.load(tmp)
                px = np.array(im.pixels[:], dtype=np.float32).reshape(im.size[1], im.size[0], 4)
                bpy.data.images.remove(im)
                if clip.get("golpe") and abs(fr - (1 + clip["golpe"] * FPS)) < 0.01:
                    px[:4, :, :3] = (0.9, 0.15, 0.1)
                fila.append(px)
            filas.append(np.concatenate(fila, axis=1))
        hoja = np.concatenate(filas[::-1], axis=0)
        h, w = hoja.shape[:2]
        img = bpy.data.images.new(nombre, w, h, alpha=True)
        img.pixels = hoja.ravel()
        img.filepath_raw = os.path.join(HOJAS, nombre + ".png")
        img.file_format = 'PNG'
        img.save()
        print("HOJA", img.filepath_raw, [round((m - 1) / FPS, 2) for m in marcas])
    if os.path.exists(tmp):
        os.remove(tmp)
    for o in list(bpy.data.objects):
        if o not in (arm, malla):
            bpy.data.objects.remove(o)

# ---------- el GLB: huesos y movimientos, sin malla ----------
if not SOLO:
    arm.animation_data.action = None
    for b in arm.pose.bones:
        b.matrix_basis = Matrix()
    for nombre, act in hechos.items():
        tr = arm.animation_data.nla_tracks.new()
        tr.name = nombre
        st = tr.strips.new(nombre, 1, act)
        st.name = nombre
    bpy.ops.object.select_all(action='DESELECT')
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(filepath=DST, export_format='GLB', use_selection=True,
                              export_animations=True, export_animation_mode='ACTIONS',
                              export_force_sampling=False, export_anim_slide_to_zero=True,
                              export_optimize_animation_size=False, export_yup=True,
                              export_skins=True, export_morph=False, export_materials='NONE')
    print("GLB", DST, os.path.getsize(DST))
    datos = {n: {"dura": round(c["claves"][-1][0], 3), "golpe": c.get("golpe"), "ciclo": bool(c.get("ciclo"))} for n, c in CLIPS.items()}
    print("DATOS", json.dumps(datos))
