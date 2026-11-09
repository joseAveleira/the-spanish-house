# Medidas (m) y pose de la muñeca. Ejes de Blender: +X = izquierda de la muñeca,
# -Y = frente (al exportar glTF el frente queda en +Z), Z = arriba.
# Origen: centro del asiento, z = 0 es la superficie de la cama.
import math
import numpy as np

R = math.radians


def rot_x(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[1.0, 0, 0], [0, c, -s], [0, s, c]])


def rot_y(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s], [0, 1.0, 0], [-s, 0, c]])


def rot_z(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.0]])


SIDES = (1, -1)          # +1 = izquierda (+X), -1 = derecha (-X)
TARGET_HEIGHT = 0.32     # altura sentada final (se reescala al exportar)

# ---------------------------------------------------------------- torso
LEAN = R(7.0)                         # recostada hacia atrás (contra el almohadón)
PIVOT = np.array([0.0, 0.0, 0.035])   # pivote del torso (cadera)
M_LEAN = rot_x(-LEAN)


def torso_to_doll(p):
    p = np.asarray(p, np.float64)
    return (p - PIVOT) @ M_LEAN.T + PIVOT


# secciones del cuerpo de vestir (coordenadas del torso antes de inclinar):
# (z, semiancho, semifondo, desplazamiento y, exponente de superelipse)
TORSO = [
    (0.066, 0.0470, 0.0370, -0.002, 2.3),
    (0.080, 0.0450, 0.0350, -0.003, 2.3),
    (0.098, 0.0458, 0.0356, -0.004, 2.3),
    (0.120, 0.0480, 0.0362, -0.004, 2.4),
    (0.142, 0.0486, 0.0360, -0.002, 2.5),
    (0.160, 0.0488, 0.0345, 0.000, 2.6),
    (0.172, 0.0478, 0.0320, 0.001, 2.6),
    (0.182, 0.0465, 0.0290, 0.002, 2.6),
    (0.188, 0.0420, 0.0262, 0.002, 2.4),
    (0.193, 0.0320, 0.0226, 0.002, 2.2),
    (0.197, 0.0230, 0.0190, 0.002, 2.0),
    (0.2005, 0.0172, 0.0158, 0.002, 2.0),
]
WAIST_Z = 0.083          # cintura (donde cuelga la falda)
SASH_Z = (0.077, 0.092)  # fajín

# ---------------------------------------------------------------- cabeza
NECK_JOINT_T = np.array([0.0, 0.002, 0.2065])
J = torso_to_doll(NECK_JOINT_T)                     # pivote de la cabeza (doll_head)
HEAD_TILT = rot_y(R(-11.0)) @ rot_x(R(9.0))         # ladeada a su derecha, algo cabizbaja
H0_FROM_J = np.array([0.0, -0.004, 0.0525])          # centro del cráneo respecto al pivote
J_LOCAL = -H0_FROM_J                                 # pivote en coords locales de cabeza
UP_LOCAL = HEAD_TILT.T @ np.array([0.0, 0.0, 1.0])   # vertical del mundo vista desde la cabeza


def head_to_obj(p):
    """Coords locales de cabeza (origen = centro del cráneo, sin ladear) -> objeto doll_head."""
    return (np.asarray(p, np.float64) + H0_FROM_J) @ HEAD_TILT.T


def head_to_doll(p):
    return J + head_to_obj(p)


def doll_to_head(p):
    return (np.asarray(p, np.float64) - J) @ HEAD_TILT - H0_FROM_J


EYE_R = 0.0096
EYE_C = {1: np.array([0.0172, -0.0296, -0.0090]), -1: np.array([-0.0172, -0.0296, -0.0090])}
GAZE_UP = R(9.0)          # mira por debajo de los párpados
GAZE_IN = {1: R(3.0), -1: R(-1.0)}   # leve estrabismo: inquieta sin ser cómico

# ---------------------------------------------------------------- brazos (doll space)
SHOULDER_T = np.array([0.0520, 0.004, 0.177])     # x * lado
ELBOW = {1: np.array([0.0690, -0.001, 0.104]), -1: np.array([-0.0670, -0.004, 0.106])}
WRIST = {1: np.array([0.0420, -0.050, 0.068]), -1: np.array([-0.0395, -0.046, 0.069])}
HAND_DIR = {1: np.array([-0.42, -1.0, -0.10]), -1: np.array([0.36, -1.0, -0.09])}
ARM_R = [(0.00, 0.0132), (0.45, 0.0126), (0.95, 0.0108), (1.05, 0.0110), (1.35, 0.0116), (1.80, 0.0092), (2.0, 0.0084)]

# ---------------------------------------------------------------- piernas (doll space)
HIP = {1: np.array([0.0265, -0.004, 0.031]), -1: np.array([-0.0265, -0.004, 0.031])}
KNEE = {1: np.array([0.0375, -0.104, 0.0262]), -1: np.array([-0.0350, -0.1065, 0.0262])}
ANKLE = {1: np.array([0.0480, -0.1915, 0.0212]), -1: np.array([-0.0430, -0.1950, 0.0212])}
THIGH_R = (0.0245, 0.0195)
FOOT_OUT = {1: R(17.0), -1: R(11.0)}   # puntas abiertas
FOOT_FWD = R(13.0)                      # puntas algo caídas hacia delante

# ---------------------------------------------------------------- falda (simulación de tela)
SKIRT_LEN_FRONT = 0.138
SKIRT_LEN_BACK = 0.092
SKIRT_SEG = 120
SKIRT_RINGS = 26
SKIRT_FRAMES = 70
SKIRT_REPEAT = 6           # repeticiones del encaje alrededor del bajo

# ---------------------------------------------------------------- presupuesto
TRI_BUDGET = 15000
HEAD_SKIN_TRIS = 3250
