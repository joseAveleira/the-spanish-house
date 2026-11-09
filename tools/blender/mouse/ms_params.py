# Medidas, puntos anatómicos y contrato del ratón (Mus musculus adulto).
# Ejes glTF: X = izquierda del ratón, Y arriba, Z hacia delante. Metros.
# Origen: suelo (y = 0), centro entre las cuatro patas en la pose de reposo (= idle).
import math
import numpy as np

# ------------------------------------------------------------------ tronco
# Estaciones del perfil (cabeza + cuerpo), de la nariz a la base de la cola:
#   z, semiancho a, y_sup, y_inf, hw (altura relativa del punto más ancho),
#   n_sup, n_inf (exponentes de superelipse arriba/abajo)
NOSE_TIP = np.array([0.0, 0.0106, 0.0416])
STATIONS = [
    (0.04155, 0.00045, 0.01102, 0.01018, 0.50, 2.0, 2.0),
    (0.0414, 0.00088, 0.01145, 0.00985, 0.50, 2.0, 2.0),
    (0.0411, 0.00130, 0.01185, 0.00948, 0.50, 2.0, 2.0),
    (0.0407, 0.00165, 0.01218, 0.00915, 0.50, 2.0, 2.0),
    (0.0402, 0.00195, 0.01248, 0.00888, 0.49, 2.0, 2.0),
    (0.0396, 0.00220, 0.01280, 0.00860, 0.48, 2.0, 2.0),
    (0.0389, 0.00248, 0.01318, 0.00835, 0.46, 2.0, 2.0),
    (0.0380, 0.00295, 0.01368, 0.00765, 0.44, 2.0, 2.0),
    (0.0368, 0.00355, 0.01432, 0.00705, 0.42, 2.0, 2.0),
    (0.0350, 0.00440, 0.01520, 0.00650, 0.42, 2.0, 2.0),
    (0.0325, 0.00540, 0.01650, 0.00612, 0.42, 2.1, 2.0),
    (0.0300, 0.00625, 0.01770, 0.00590, 0.43, 2.1, 2.0),
    (0.0275, 0.00695, 0.01880, 0.00578, 0.44, 2.1, 2.1),
    (0.0250, 0.00750, 0.01975, 0.00572, 0.45, 2.1, 2.2),
    (0.0220, 0.00785, 0.02050, 0.00570, 0.45, 2.2, 2.2),
    (0.0190, 0.00805, 0.02095, 0.00560, 0.45, 2.2, 2.3),
    (0.0160, 0.00830, 0.02100, 0.00540, 0.44, 2.2, 2.4),
    (0.0120, 0.00920, 0.02160, 0.00490, 0.42, 2.2, 2.5),
    (0.0070, 0.01050, 0.02290, 0.00430, 0.40, 2.2, 2.6),
    (0.0010, 0.01190, 0.02490, 0.00380, 0.39, 2.2, 2.7),
    (-0.0060, 0.01260, 0.02680, 0.00350, 0.38, 2.2, 2.8),
    (-0.0130, 0.01320, 0.02840, 0.00330, 0.37, 2.2, 2.9),
    (-0.0200, 0.01330, 0.02860, 0.00340, 0.36, 2.2, 3.0),
    (-0.0255, 0.01270, 0.02720, 0.00400, 0.37, 2.2, 2.8),
    (-0.0300, 0.01120, 0.02440, 0.00530, 0.41, 2.1, 2.4),
    (-0.0335, 0.00860, 0.02040, 0.00680, 0.45, 2.0, 2.1),
    (-0.0353, 0.00570, 0.01680, 0.00790, 0.48, 2.0, 2.0),
    (-0.0363, 0.00330, 0.01360, 0.00870, 0.50, 2.0, 2.0),
]

# filas del tronco: (z, nº de vértices en el anillo). Cabeza densa, cuerpo ligero.
N_HEAD = 48
N_BODY = 34


def trunk_rows():
    rows = [(0.04155, 24), (0.0414, 24), (0.0411, 32), (0.0407, N_HEAD), (0.0402, N_HEAD),
            (0.0396, N_HEAD), (0.0389, N_HEAD)]
    z = 0.0389
    while z > 0.0165:
        z -= 0.00072
        rows.append((round(z, 6), N_HEAD))
    z = rows[-1][0]
    step = (z + 0.0300) / 24.0
    for k in range(1, 25):
        rows.append((round(z - k * step, 6), N_BODY))
    rows += [(-0.0318, N_BODY), (-0.0332, 26), (-0.0345, 20), (-0.0355, 14), (-0.0362, 10)]
    return rows


# ------------------------------------------------------------------ boca
JAW_FRONT_Z = 0.0381      # borde delantero del labio inferior (corte frontal)
JAW_CORNER_Z = 0.0309     # comisura (el corte lateral termina aquí)
JAW_HALF_COLS = 7         # columnas a cada lado del eje ventral (de N_HEAD) = labio inferior

# ------------------------------------------------------------------ cola
TAIL_LEN = 0.075
TAIL_R0 = 0.00125         # radio en la base
TAIL_R1 = 0.00034         # radio en la punta
TAIL_SIDES = 8
TAIL_ROWS = 46
# camino de reposo: baja desde la base hasta el suelo y se apoya con una curva suave
TAIL_CTRL = [(0.0, 0.0110, -0.0370), (0.0, 0.0105, -0.0400), (0.0, 0.0084, -0.0445), (0.0004, 0.0044, -0.0503),
             (0.0018, 0.0017, -0.0575), (0.0052, 0.0011, -0.0670), (0.0098, 0.0009, -0.0775),
             (0.0115, 0.0007, -0.0885), (0.0085, 0.0005, -0.0995), (0.0030, 0.0004, -0.1095),
             (-0.0010, 0.0004, -0.1180)]

# ------------------------------------------------------------------ extremidades (lado izquierdo, x > 0)
# pata delantera: hombro, codo, muñeca, nudillos (hueso hand), puntas de uñas
F_SHOULDER = np.array([0.0062, 0.0118, 0.0180])
F_ELBOW = np.array([0.0080, 0.0066, 0.0150])
F_WRIST = np.array([0.0062, 0.0017, 0.0200])
F_KNUCKLE = np.array([0.0060, 0.0008, 0.0236])
# pata trasera: cadera, rodilla, talón, base de los dedos
H_HIP = np.array([0.0075, 0.0130, -0.0200])
H_KNEE = np.array([0.0098, 0.0064, -0.0105])
H_ANKLE = np.array([0.0112, 0.0020, -0.0285])
H_TOEBASE = np.array([0.0124, 0.0008, -0.0172])

# ------------------------------------------------------------------ cabeza
EAR_BASE_Z = 0.0207
EAR_BASE_THETA = 0.700 * math.pi     # ángulo en la sección (0 = vientre, pi = lomo)
EAR_H = 0.0136
EAR_W = 0.0126
EYE_R = 0.00162
EYE_Z = 0.0286
EYE_THETA = 0.620 * math.pi
EYE_OUT = 0.00098                    # cuánto sobresale el ojo de la superficie

# ------------------------------------------------------------------ esqueleto (cabeza -> cola, glTF)
SPINE = {
    "hips": ((0.0, 0.0148, -0.0300), (0.0, 0.0170, -0.0170)),
    "spine1": ((0.0, 0.0170, -0.0170), (0.0, 0.0177, -0.0060)),
    "spine2": ((0.0, 0.0177, -0.0060), (0.0, 0.0172, 0.0040)),
    "chest": ((0.0, 0.0172, 0.0040), (0.0, 0.0160, 0.0135)),
    "neck": ((0.0, 0.0160, 0.0135), (0.0, 0.0146, 0.0205)),
    "head": ((0.0, 0.0146, 0.0205), (0.0, 0.0120, 0.0385)),
    "jaw": ((0.0, 0.0099, 0.0284), (0.0, 0.0078, 0.0378)),
    "nose": ((0.0, 0.0117, 0.0350), (0.0, 0.0108, 0.0410)),
}
MOUTH_PT = np.array([0.0, 0.0077, 0.03865])   # punta de los incisivos (mordisco)

DEFORM_BONES = ["hips", "spine1", "spine2", "chest", "neck", "head", "jaw", "nose", "ear_L", "ear_R",
                "arm_L", "forearm_L", "hand_L", "arm_R", "forearm_R", "hand_R",
                "thigh_L", "shin_L", "foot_L", "thigh_R", "shin_R", "foot_R"] + ["tail%d" % i for i in range(1, 9)]
LEAF_BONES = ["fclaw_L", "fclaw_R", "hclaw_L", "hclaw_R", "mouth", "nose_tip"]
ALL_BONES = ["root"] + DEFORM_BONES + LEAF_BONES

# ------------------------------------------------------------------ pared del lavabo (rear/scratch/slip)
WALL_Z0 = 0.040
WALL_TILT = math.radians(20.0)
# distancia con signo (positiva del lado del ratón): d = sin(t)*y - cos(t)*(z - z0)
WALL_N = np.array([0.0, math.sin(WALL_TILT), -math.cos(WALL_TILT)])


def wall_dist(p):
    p = np.asarray(p, np.float64)
    return math.sin(WALL_TILT) * p[..., 1] - math.cos(WALL_TILT) * (p[..., 2] - WALL_Z0)


# ------------------------------------------------------------------ animaciones
FPS = 60
CLIPS = [  # nombre, duración (s), bucle
    ("idle", 2.8, True),
    ("sniff", 1.2, True),
    ("walk", 0.45, True),
    ("rear", 0.7, False),
    ("scratch", 0.6, True),
    ("slip", 0.7, False),
    ("bite", 0.35, False),
    ("hang", 0.8, True),
    ("fall", 0.4, True),
    ("run", 13 / 60.0, True),
    ("dead", 2 / 60.0, False),
]

TRI_BODY_MAX = 9000
TRI_TOTAL_MAX = 11000
