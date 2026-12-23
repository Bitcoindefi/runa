# golpes_heroe.py: las poses clave de los clips de pelea (los lee animar_heroe.py).
#
# Ejes del personaje: (izquierda, arriba, adelante), en metros del modelo (1,70 m).
#   cadera    corrimiento desde la pose de reposo
#   cadera_g  (yaw, pitch, roll) en grados: + gira a su izquierda, + se inclina
#             adelante, + se inclina a su derecha. Igual `pecho` y `cabeza`, que son
#             absolutos (no se suman a la cadera).
#   manoI, manoD   la muneca, desde el pecho (Spine). Con marco 'pecho' giran con el
#             torso; con 'mundo', no. El hombro esta en (+-0.305, 0.04, 0) y el brazo
#             llega a 0.39.
#   codoI, codoD   hacia donde apunta el codo
#   arma      hacia donde apunta el arma, sin girar con el cuerpo
#   pulgar    hacia donde mira el pulgar cuando el arma sigue la linea del antebrazo
#   asta      (metros sobre el arma desde la mano izquierda, cuanto agarra 0..1, y un
#             corrimiento x, y, z): la mano derecha en el asta o en la cuerda
#   pieI, pieD     (x, z de la punta, yaw, alto, grados que levanta el talon)
#
# Una clave es (segundos, pose[, 'seco']). 'seco' es el impacto: llega con velocidad y
# frena. `golpe` es el segundo en que pega: la pagina hace caer ahi el dano.
import math

# El giro del arma en su soporte, como handPiece en tripo-heroe.html.
AGARRE = {
    "espada": math.pi / 2 + 0.3, "daga": math.pi / 2 + 0.3, "martillo": math.pi / 2 + 0.3,
    "lanza": math.pi / 2 + 0.3, "baculo": math.pi / 2 + 0.3, "ballesta": math.pi / 2,
    "arco": 0.0, "puno": math.pi / 2 + 0.3,
}
# De la mano a la punta, en metros del modelo sin escalar.
LARGO = {"espada": 0.98, "daga": 0.5, "martillo": 0.96, "lanza": 1.12, "baculo": 0.95,
         "ballesta": 0.6, "arco": 0.68, "puno": 0.1}
_F, _M, _O = (0.8, 0.83, 0.88, 1), (0.4, 0.25, 0.13, 1), (0.9, 0.7, 0.25, 1)
# Armas de prueba para las hojas: cajas (centro, tamano, color).
PRUEBA = {
    "espada": [(0, 0.52, 0, 0.09, 0.9, 0.02, _F), (0, 0.07, 0, 0.26, 0.05, 0.06, _O), (0, -0.03, 0, 0.04, 0.18, 0.04, _M)],
    "daga": [(0, 0.27, 0, 0.07, 0.42, 0.02, _F), (0, 0.05, 0, 0.16, 0.03, 0.05, _O), (0, -0.04, 0, 0.04, 0.14, 0.04, _M)],
    "martillo": [(0, 0.38, 0, 0.05, 1.14, 0.05, _M), (0, 0.86, 0, 0.2, 0.2, 0.42, _F)],
    "lanza": [(0, 0.2, 0, 0.045, 1.6, 0.045, _M), (0, 1.05, 0, 0.1, 0.26, 0.03, _F)],
    "baculo": [(0, 0.1, 0, 0.05, 1.6, 0.05, _M), (0, 0.94, 0, 0.15, 0.15, 0.15, (0.3, 0.7, 1, 1))],
    "ballesta": [(0, 0.1, 0, 0.07, 0.85, 0.1, _M), (0, 0.45, 0, 0.8, 0.05, 0.05, _F)],
    "arco": [(0, 0.42, 0.06, 0.04, 0.4, 0.05, _M), (0, -0.42, 0.06, 0.04, 0.4, 0.05, _M),
             (0, 0, 0.13, 0.05, 0.5, 0.05, _M), (0, 0, -0.06, 0.012, 1.25, 0.012, _F)],
    "puno": [],
}


def con(base, **kw):
    p = dict(base)
    p.update(kw)
    return p


# ---------- las guardias ----------
GUARDIA = dict(
    tipo="espada", marco="pecho",
    cadera=(0.0, -0.075, 0.03), cadera_g=(-26, 4, 0), pecho=(-14, 9, 0), cabeza=(0, 4, 0),
    manoI=(0.30, -0.13, 0.27), codoI=(0.7, -1, -0.3), arma=(-0.12, 0.72, 0.68), pulgar=None,
    manoD=(-0.27, -0.13, 0.25), codoD=(-0.8, -1, -0.2), asta=(0, 0, 0, 0, 0),
    pieI=(0.10, 0.36, 8, 0, 0), pieD=(-0.24, -0.16, -52, 0, 0),
)
G_DAGA = con(GUARDIA, tipo="daga", cadera=(0, -0.095, 0.05), pecho=(-18, 14, 0),
             manoI=(0.27, -0.10, 0.29), arma=(-0.1, 0.45, 0.88))
G_MARTILLO = con(GUARDIA, tipo="martillo", cadera=(0, -0.085, 0.0), pecho=(-6, 8, 0),
                 manoI=(0.36, -0.12, 0.2), arma=(0.12, 0.88, 0.42))
G_PUNO = con(GUARDIA, tipo="puno", cadera=(0, -0.08, 0.02), pecho=(-20, 10, 0),
             manoI=(0.22, 0.0, 0.29), manoD=(-0.2, -0.02, 0.24), arma=(0, 1, 0.2))
G_LANZA = con(GUARDIA, tipo="lanza", marco="mundo", cadera=(0, -0.09, 0.0), cadera_g=(-48, 4, 0),
              pecho=(-50, 6, 0), manoI=(0.05, -0.16, 0.44), codoI=(0.5, -1, -0.2),
              arma=(0.0, 0.16, 1), pulgar=(0, 1, 0.1), manoD=(-0.1, -0.2, 0.0), codoD=(-1, -0.3, -0.7),
              asta=(-0.44, 1, 0, 0, 0))
G_ARCO = con(GUARDIA, tipo="arco", marco="mundo", cadera=(0, -0.055, 0.0), cadera_g=(-52, 2, 0),
             pecho=(-52, 4, 0), manoI=(0.14, -0.2, 0.47), codoI=(0.8, -0.8, 0),
             arma=(-0.22, 0.95, -0.12), flecha=(0.05, -0.18, 1), pulgar=(-0.1, 1, 0.2),
             manoD=(-0.02, -0.16, 0.3), codoD=(-1, -0.5, -0.4), asta=(0, 0.0, 0, 0, 0))
G_BALLESTA = con(GUARDIA, tipo="ballesta", marco="mundo", cadera=(0, -0.07, 0.0), cadera_g=(-38, 3, 0),
                 pecho=(-34, 8, 0), manoI=(0.08, -0.13, 0.42), codoI=(0.6, -1, 0),
                 arma=(-0.02, -0.12, 1), pulgar=(0, 1, 0.1), manoD=(-0.08, -0.14, 0.14), codoD=(-1, -0.6, -0.3),
                 asta=(-0.24, 1, 0, -0.05, 0))
G_BACULO = con(GUARDIA, tipo="baculo", cadera=(0, -0.05, 0.0), pecho=(-8, 5, 0),
               manoI=(0.34, -0.08, 0.25), arma=(0.05, 0.98, 0.18), manoD=(-0.24, -0.10, 0.27))


def respira(g, T=1.7, **mas):
    """La guardia en ciclo: el peso va y viene y las manos respiran."""
    x, y, z = g["cadera"]
    li, ld = g["manoI"], g["manoD"]
    ya, pi, ro = g["pecho"]
    a = con(g)
    b = con(g, cadera=(x + 0.006, y - 0.012, z + 0.012), pecho=(ya + 1.5, pi + 1.6, ro),
            manoI=(li[0], li[1] - 0.012, li[2] + 0.004), manoD=(ld[0], ld[1] - 0.01, ld[2]))
    c = con(g, cadera=(x - 0.004, y + 0.004, z - 0.008), pecho=(ya - 1.2, pi - 0.8, ro),
            manoI=(li[0], li[1] + 0.008, li[2] - 0.006), manoD=(ld[0], ld[1] + 0.008, ld[2] + 0.004))
    return dict(ciclo=True, cuadros=4, claves=[(0, a), (T * 0.33, b), (T * 0.7, c), (T, a)])


# ---------- los golpes ----------
def tajo():
    g = GUARDIA
    return dict(golpe=0.3, claves=[
        (0, g),
        # el peso atras y la espada sobre el hombro
        (0.185, con(g, cadera=(0.02, -0.07, -0.05), cadera_g=(-6, 0, 0), pecho=(30, -4, 6), cabeza=(-2, 3, 0),
                   manoI=(0.42, 0.24, -0.02), codoI=(1, -0.3, -0.5), arma=(0.25, 0.75, -0.62),
                   manoD=(-0.26, -0.05, 0.28), pieI=(0.12, 0.36, 8, 0.02, 12))),
        (0.245, con(g, cadera=(0.01, -0.09, 0.04), cadera_g=(-22, 4, 0), pecho=(6, 6, 0), cabeza=(0, 5, 0),
                    manoI=(0.36, 0.2, 0.2), codoI=(1, -0.4, -0.2), arma=(0.38, 0.85, 0.35),
                    manoD=(-0.3, -0.12, 0.2), pieI=(0.12, 0.5, 6, 0.05, 6))),
        (0.3, con(g, cadera=(0.0, -0.13, 0.14), cadera_g=(-40, 8, 0), pecho=(-30, 17, -4), cabeza=(0, 8, 0),
                  manoI=(0.16, -0.05, 0.33), codoI=(0.9, -0.8, 0), arma=(-0.1, -0.05, 1),
                  manoD=(-0.36, -0.2, 0.05), codoD=(-0.8, -0.6, -0.8), pieI=(0.12, 0.54, 4, 0, 0),
                  pieD=(-0.24, -0.16, -46, 0, 22)), 'seco'),
        (0.38, con(g, cadera=(-0.01, -0.145, 0.16), cadera_g=(-46, 9, 0), pecho=(-48, 22, -6), cabeza=(-4, 10, 0),
                   manoI=(0.06, -0.2, 0.26), codoI=(1, -0.6, 0.2), arma=(-0.82, -0.42, 0.42),
                   manoD=(-0.38, -0.22, -0.02), codoD=(-0.8, -0.6, -0.8), pieI=(0.12, 0.54, 4, 0, 0),
                   pieD=(-0.24, -0.16, -46, 0, 26))),
        (0.47, con(g, cadera=(-0.01, -0.135, 0.14), cadera_g=(-44, 8, 0), pecho=(-50, 20, -6), cabeza=(-3, 8, 0),
                   manoI=(0.06, -0.2, 0.25), codoI=(1, -0.6, 0.2), arma=(-0.9, -0.3, 0.2),
                   manoD=(-0.36, -0.2, 0.02), codoD=(-0.8, -0.6, -0.6), pieI=(0.12, 0.54, 4, 0, 0),
                   pieD=(-0.24, -0.16, -46, 0, 22))),
        (0.6, con(g, cadera=(0, -0.09, 0.06), pecho=(-24, 12, 0), manoI=(0.24, -0.16, 0.27),
                  arma=(-0.5, 0.5, 0.65), pieI=(0.11, 0.42, 6, 0.03, 0))),
        (0.74, g),
    ])


def reves():
    # la vuelta: sale del lado derecho y barre hacia su izquierda
    g = GUARDIA
    return dict(golpe=0.28, claves=[
        (0, g),
        (0.17, con(g, cadera=(-0.03, -0.095, -0.03), cadera_g=(-40, 4, 0), pecho=(-52, 6, -5), cabeza=(-4, 4, 0),
                   manoI=(0.05, 0.03, 0.28), codoI=(1, -0.3, 0.3), arma=(-0.72, 0.55, -0.4),
                   manoD=(-0.34, -0.12, 0.12), codoD=(-0.8, -0.6, -0.8), pieD=(-0.24, -0.16, -50, 0, 8))),
        (0.228, con(g, cadera=(0.0, -0.11, 0.06), cadera_g=(-30, 5, 0), pecho=(-28, 9, 0), cabeza=(0, 5, 0),
                    manoI=(0.17, 0.04, 0.33), codoI=(1, -0.5, 0), arma=(-0.75, 0.25, 0.6),
                    manoD=(-0.34, -0.15, 0.1), codoD=(-0.8, -0.6, -0.8), pieI=(0.12, 0.46, 8, 0.04, 6))),
        (0.28, con(g, cadera=(0.02, -0.12, 0.12), cadera_g=(-14, 7, 0), pecho=(4, 12, 4), cabeza=(0, 7, 0),
                   manoI=(0.33, -0.02, 0.36), codoI=(1, -0.7, 0), arma=(0.12, -0.02, 1),
                   manoD=(-0.34, -0.17, 0.1), codoD=(-0.8, -0.6, -0.8), pieI=(0.13, 0.5, 8, 0, 0),
                   pieD=(-0.24, -0.16, -46, 0, 14)), 'seco'),
        (0.36, con(g, cadera=(0.03, -0.12, 0.13), cadera_g=(-6, 7, 0), pecho=(26, 12, 8), cabeza=(2, 7, 0),
                   manoI=(0.52, 0.0, 0.2), codoI=(0.6, -1, -0.3), arma=(0.88, 0.05, 0.46),
                   manoD=(-0.32, -0.15, 0.16), pieI=(0.13, 0.5, 8, 0, 0), pieD=(-0.24, -0.16, -46, 0, 14))),
        (0.45, con(g, cadera=(0.03, -0.115, 0.11), cadera_g=(-8, 6, 0), pecho=(24, 11, 7), cabeza=(2, 6, 0),
                   manoI=(0.52, 0.0, 0.16), codoI=(0.6, -1, -0.3), arma=(0.92, 0.2, 0.3),
                   manoD=(-0.32, -0.15, 0.16), pieI=(0.13, 0.5, 8, 0, 0), pieD=(-0.24, -0.16, -46, 0, 10))),
        (0.58, con(g, cadera=(0.01, -0.09, 0.06), pecho=(2, 10, 2), manoI=(0.38, -0.1, 0.25),
                   arma=(0.4, 0.62, 0.65), pieI=(0.11, 0.42, 8, 0.03, 0))),
        (0.72, g),
    ])


def puntazo():
    # la daga: corto, rapido y desde abajo
    g = G_DAGA
    return dict(golpe=0.18, claves=[
        (0, g),
        (0.09, con(g, cadera=(0.01, -0.12, -0.01), cadera_g=(-14, 6, 0), pecho=(12, 12, 0),
                   manoI=(0.36, -0.2, 0.06), codoI=(0.5, -0.6, -1), arma=(0.02, 0.1, 1), pulgar=(0, 1, 0),
                   manoD=(-0.24, -0.04, 0.3))),
        (0.18, con(g, cadera=(0.0, -0.14, 0.2), cadera_g=(-44, 10, 0), pecho=(-40, 20, 0), cabeza=(0, 6, 0),
                   manoI=(0.26, 0.0, 0.385), codoI=(0.8, -1, 0), arma=(-0.03, 0.08, 1), pulgar=(0, 1, 0),
                   manoD=(-0.36, -0.2, 0.02), codoD=(-0.8, -0.6, -0.8), pieI=(0.1, 0.62, 4, 0, 0),
                   pieD=(-0.24, -0.16, -44, 0, 28)), 'seco'),
        (0.25, con(g, cadera=(0.0, -0.14, 0.2), cadera_g=(-44, 10, 0), pecho=(-42, 20, 0), cabeza=(0, 6, 0),
                   manoI=(0.26, 0.0, 0.38), codoI=(0.8, -1, 0), arma=(-0.03, 0.12, 1), pulgar=(0, 1, 0),
                   manoD=(-0.36, -0.2, 0.02), codoD=(-0.8, -0.6, -0.8), pieI=(0.1, 0.62, 4, 0, 0),
                   pieD=(-0.24, -0.16, -44, 0, 28))),
        (0.37, con(g, cadera=(0, -0.1, 0.09), pulgar=(0, 1, 0), pieI=(0.1, 0.44, 6, 0.04, 0))),
        (0.5, con(g, pulgar=(0, 1, 0))),
    ])


def estocada():
    # la lanza a dos manos: carga el cuerpo atras y sale en linea
    g = G_LANZA
    return dict(golpe=0.3, claves=[
        (0, g),
        (0.17, con(g, cadera=(0.0, -0.11, -0.1), cadera_g=(-58, 2, 0), pecho=(-64, 0, 4), cabeza=(0, 4, 0),
                   manoI=(0.05, -0.12, 0.3), arma=(0.0, 0.05, 1), pieI=(0.1, 0.36, 4, 0.02, 10))),
        (0.3, con(g, cadera=(0.0, -0.16, 0.2), cadera_g=(-36, 10, 0), pecho=(-34, 17, 0), cabeza=(0, 8, 0),
                  manoI=(0.08, -0.03, 0.56), codoI=(0.7, -1, 0), arma=(0.0, -0.02, 1), codoD=(-1, -0.4, 0),
                  asta=(-0.4, 1, 0, 0, 0), pieI=(0.1, 0.68, 4, 0, 0), pieD=(-0.24, -0.16, -46, 0, 30)), 'seco'),
        (0.39, con(g, cadera=(0.0, -0.16, 0.21), cadera_g=(-35, 10, 0), pecho=(-32, 17, 0), cabeza=(0, 8, 0),
                   manoI=(0.08, -0.03, 0.56), codoI=(0.7, -1, 0), arma=(0.0, 0.0, 1), codoD=(-1, -0.4, 0),
                   asta=(-0.4, 1, 0, 0, 0), pieI=(0.1, 0.68, 4, 0, 0), pieD=(-0.24, -0.16, -46, 0, 32))),
        (0.56, con(g, cadera=(0, -0.12, 0.05), cadera_g=(-48, 5, 0), pecho=(-52, 8, 0),
                   manoI=(0.05, -0.13, 0.38), arma=(0.0, 0.1, 1), pieI=(0.1, 0.46, 6, 0.04, 0))),
        (0.74, g),
    ])


def mazazo():
    # el martillo: sube despacio, cae con todo el cuerpo y tarda en volver
    g = G_MARTILLO
    return dict(golpe=0.42, claves=[
        (0, g),
        (0.14, con(g, cadera=(0.02, -0.11, -0.04), cadera_g=(-10, 4, 0), pecho=(16, 10, 4),
                   manoI=(0.42, -0.02, 0.04), codoI=(1, -0.6, -0.6), arma=(0.3, 0.6, -0.72))),
        (0.31, con(g, cadera=(0.02, 0.0, -0.05), cadera_g=(-4, -4, 0), pecho=(22, -14, 6), cabeza=(-2, -4, 0),
                   manoI=(0.37, 0.39, 0.0), codoI=(1, 0, 0.3), arma=(0.1, 0.62, -0.78),
                   manoD=(-0.28, 0.06, 0.24), pieI=(0.12, 0.4, 8, 0.07, 8), pieD=(-0.24, -0.16, -50, 0, 14))),
        (0.368, con(g, cadera=(0.0, -0.08, 0.06), cadera_g=(-18, 8, 0), pecho=(2, 12, 0), cabeza=(0, 4, 0),
                    manoI=(0.33, 0.3, 0.24), codoI=(1, -0.2, 0.2), arma=(0.05, 0.85, 0.5),
                    manoD=(-0.3, -0.05, 0.2), pieI=(0.12, 0.54, 6, 0.03, 4))),
        (0.42, con(g, cadera=(0.0, -0.21, 0.16), cadera_g=(-30, 18, 0), pecho=(-22, 38, -3), cabeza=(0, 14, 0),
                   manoI=(0.22, -0.02, 0.37), codoI=(1, -0.6, 0), arma=(-0.04, -0.42, 0.9),
                   manoD=(-0.36, -0.14, 0.02), codoD=(-1, -0.3, -0.8), pieI=(0.12, 0.58, 4, 0, 0),
                   pieD=(-0.24, -0.16, -46, 0, 26)), 'seco'),
        (0.5, con(g, cadera=(0.0, -0.235, 0.17), cadera_g=(-31, 20, 0), pecho=(-24, 43, -3), cabeza=(0, 18, 0),
                  manoI=(0.22, -0.05, 0.36), codoI=(1, -0.6, 0), arma=(-0.05, -0.5, 0.86),
                  manoD=(-0.36, -0.14, 0.0), codoD=(-1, -0.3, -0.8), pieI=(0.12, 0.58, 4, 0, 0),
                  pieD=(-0.24, -0.16, -46, 0, 28))),
        (0.64, con(g, cadera=(0.0, -0.21, 0.15), cadera_g=(-30, 17, 0), pecho=(-22, 36, -2), cabeza=(0, 12, 0),
                   manoI=(0.23, -0.06, 0.35), codoI=(1, -0.6, 0), arma=(-0.04, -0.36, 0.93),
                   manoD=(-0.34, -0.14, 0.06), codoD=(-1, -0.4, -0.7), pieI=(0.12, 0.58, 4, 0, 0),
                   pieD=(-0.24, -0.16, -46, 0, 22))),
        (0.82, con(g, cadera=(0, -0.12, 0.06), pecho=(-10, 16, 0), manoI=(0.33, -0.12, 0.25),
                   arma=(0.05, 0.4, 0.9), pieI=(0.11, 0.44, 6, 0.04, 0))),
        (1.0, g),
    ])


def jab():
    g = G_PUNO
    fuera = dict(cadera=(0, -0.12, 0.17), cadera_g=(-52, 9, 0), pecho=(-58, 15, 0), cabeza=(0, 6, 0),
                 manoI=(0.34, 0.06, 0.385), codoI=(1, -0.6, 0), manoD=(-0.22, 0.02, 0.2),
                 pieI=(0.1, 0.56, 4, 0, 0), pieD=(-0.24, -0.16, -48, 0, 24))
    return dict(golpe=0.16, claves=[
        (0, g),
        (0.08, con(g, cadera=(0, -0.09, -0.03), cadera_g=(-14, 4, 0), pecho=(4, 8, 0), manoI=(0.3, -0.03, 0.14),
                   codoI=(0.6, -0.8, -1))),
        (0.16, con(g, **fuera), "seco"),
        (0.22, con(g, **fuera)),
        (0.45, g),
    ])


def directo():
    # el otro puno, con la cadera
    g = G_PUNO
    fuera = dict(cadera=(0.03, -0.13, 0.19), cadera_g=(22, 10, 0), pecho=(56, 17, 0), cabeza=(0, 7, 0),
                 manoD=(-0.33, 0.06, 0.385), codoD=(-1, -0.5, 0), manoI=(0.24, -0.02, 0.2),
                 pieI=(0.1, 0.52, 8, 0, 0), pieD=(-0.2, -0.1, -8, 0, 40))
    return dict(golpe=0.2, claves=[
        (0, g),
        (0.1, con(g, cadera=(-0.02, -0.1, -0.05), cadera_g=(-44, 4, 0), pecho=(-52, 6, 0),
                  manoD=(-0.32, -0.08, 0.08), codoD=(-0.6, -0.7, -1))),
        (0.2, con(g, **fuera), "seco"),
        (0.27, con(g, **fuera)),
        (0.52, g),
    ])


def flechazo():
    # sube el arco, tensa hasta el pecho y suelta
    g = G_ARCO
    alto = dict(cadera=(0, -0.045, -0.02), cadera_g=(-62, 0, 0), pecho=(-66, -2, 0), cabeza=(0, 0, 0),
                manoI=(0.1, 0.06, 0.63), codoI=(0.9, -0.6, 0), arma=(-0.14, 0.98, 0.0), flecha=(0, 0.03, 1),
                pulgar=(-0.1, 1, 0), codoD=(-1, 0.1, -0.6))
    return dict(golpe=0.42, claves=[
        (0, g),
        (0.14, con(g, **alto, manoD=(-0.02, 0.03, 0.42))),
        (0.32, con(g, **alto, manoD=(-0.09, 0.06, 0.03))),
        (0.42, con(g, **alto, manoD=(-0.1, 0.06, 0.0))),
        (0.47, con(g, **con(alto, manoI=(0.13, 0.05, 0.64), arma=(-0.14, 0.98, 0.12), pecho=(-72, -4, 0)),
                   manoD=(-0.3, 0.06, -0.24))),
        (0.62, con(g, **con(alto, manoI=(0.12, 0.02, 0.63), arma=(-0.16, 0.98, 0.08), pecho=(-70, -2, 0)),
                   manoD=(-0.3, 0.02, -0.2))),
        (0.86, g),
    ])


def virote():
    g = G_BALLESTA
    apunta = dict(cadera=(0, -0.08, 0.02), cadera_g=(-42, 4, 0), pecho=(-40, 7, 0), cabeza=(-3, 6, 0),
                  manoI=(0.05, 0.0, 0.46), arma=(0, 0.0, 1), codoD=(-1, -0.4, -0.3), asta=(-0.24, 1, 0, -0.05, 0))
    return dict(golpe=0.2, claves=[
        (0, g),
        (0.13, con(g, **apunta)),
        (0.2, con(g, **apunta)),
        (0.24, con(g, **con(apunta, cadera=(0, -0.08, -0.04), pecho=(-46, 2, 0), manoI=(0.06, 0.03, 0.4),
                            arma=(0, 0.17, 1), codoI=(1, -0.5, 0)))),
        (0.38, con(g, **con(apunta, cadera=(0, -0.08, 0.0), manoI=(0.05, 0.0, 0.44), arma=(0, 0.04, 1), codoI=(0.8, -0.8, 0)))),
        (0.6, g),
    ])


def hechizo():
    # el baculo: junta la luz arriba y la empuja adelante
    g = G_BACULO
    return dict(golpe=0.36, claves=[
        (0, g),
        (0.2, con(g, cadera=(0.01, -0.03, -0.06), cadera_g=(-10, -2, 0), pecho=(16, -8, 3), cabeza=(0, -2, 0),
                  manoI=(0.36, 0.2, 0.12), codoI=(1, -0.6, -0.2), arma=(0.06, 0.96, -0.26),
                  manoD=(-0.3, 0.02, 0.12), codoD=(-0.8, -0.6, -0.8))),
        (0.36, con(g, cadera=(0.0, -0.1, 0.12), cadera_g=(-30, 8, 0), pecho=(-18, 16, 0), cabeza=(0, 7, 0),
                   manoI=(0.25, 0.08, 0.37), codoI=(1, -0.7, 0), arma=(-0.02, 0.6, 0.8),
                   manoD=(-0.18, 0.06, 0.365), codoD=(-1, -0.7, 0), pieI=(0.11, 0.5, 6, 0, 0),
                   pieD=(-0.24, -0.16, -48, 0, 20)), 'seco'),
        (0.52, con(g, cadera=(0.0, -0.1, 0.13), cadera_g=(-30, 8, 0), pecho=(-18, 15, 0), cabeza=(0, 6, 0),
                   manoI=(0.25, 0.1, 0.36), codoI=(1, -0.7, 0), arma=(-0.02, 0.66, 0.75),
                   manoD=(-0.18, 0.08, 0.36), codoD=(-1, -0.7, 0), pieI=(0.11, 0.5, 6, 0, 0),
                   pieD=(-0.24, -0.16, -48, 0, 20))),
        (0.7, con(g, cadera=(0, -0.07, 0.05), pieI=(0.1, 0.42, 8, 0.03, 0))),
        (0.84, g),
    ])


# ---------- recibir, cubrirse, caer y festejar ----------
CUBRE = con(GUARDIA, cadera=(0, -0.13, -0.02), cadera_g=(8, 8, 0), pecho=(24, 16, 0), cabeza=(0, 10, 0),
            manoD=(-0.14, 0.06, 0.3), codoD=(-1, -0.5, 0.2), manoI=(0.36, -0.12, 0.1), codoI=(0.7, -0.7, -1),
            arma=(0.2, 0.5, 0.84))


def golpeado():
    g = GUARDIA
    return dict(claves=[
        (0, g),
        (0.07, con(g, cadera=(0.02, -0.1, -0.09), cadera_g=(-16, -6, 0), pecho=(12, -17, 7), cabeza=(14, -14, 6),
                   manoI=(0.4, -0.06, 0.2), arma=(0.35, 0.75, 0.5), manoD=(-0.4, 0.0, 0.14), codoD=(-1, -0.7, 0),
                   pieD=(-0.26, -0.2, -52, 0.02, 0))),
        (0.17, con(g, cadera=(0.02, -0.14, -0.1), cadera_g=(-16, 2, 0), pecho=(6, 4, 5), cabeza=(8, 6, 4),
                   manoI=(0.36, -0.14, 0.2), arma=(0.25, 0.6, 0.72), manoD=(-0.34, -0.12, 0.16),
                   pieD=(-0.26, -0.24, -52, 0, 0))),
        (0.42, g),
    ])


def caida():
    # las rodillas ceden, se apoya en una y se vence hacia adelante
    g = GUARDIA
    return dict(cuadros=8, claves=[
        (0, g),
        (0.12, con(g, cadera=(0.02, -0.1, -0.08), pecho=(14, -16, 8), cabeza=(14, -16, 8),
                   manoI=(0.42, -0.04, 0.16), arma=(0.4, 0.6, 0.5), manoD=(-0.4, 0.0, 0.12))),
        (0.42, con(g, cadera=(0.0, -0.36, 0.0), cadera_g=(-10, 10, 0), pecho=(4, 18, 4), cabeza=(6, 26, 6),
                   manoI=(0.4, -0.26, 0.14), arma=(0.5, -0.1, 0.86), manoD=(-0.36, -0.26, 0.12),
                   pieI=(0.16, 0.26, 14, 0, 6), pieD=(-0.2, -0.36, -20, 0, 58))),
        (0.56, con(g, cadera=(0.0, -0.40, 0.02), cadera_g=(-8, 16, 0), pecho=(2, 30, 4), cabeza=(4, 44, 6),
                   manoI=(0.38, -0.29, 0.16), arma=(0.5, -0.18, 0.85), manoD=(-0.34, -0.28, 0.16),
                   pieI=(0.16, 0.26, 14, 0, 8), pieD=(-0.2, -0.38, -16, 0, 64))),
        (0.95, con(g, cadera=(0.0, -0.42, 0.02), cadera_g=(-8, 22, 0), pecho=(0, 48, 3), cabeza=(2, 66, 5),
                   manoI=(0.34, -0.3, 0.18), arma=(0.45, -0.1, 0.88), manoD=(-0.3, -0.3, 0.18),
                   pieI=(0.16, 0.26, 14, 0, 8), pieD=(-0.2, -0.38, -16, 0, 66))),
        (1.2, con(g, cadera=(0.0, -0.42, 0.02), cadera_g=(-8, 22, 0), pecho=(0, 46, 3), cabeza=(2, 64, 5),
                  manoI=(0.34, -0.3, 0.18), arma=(0.45, -0.1, 0.88), manoD=(-0.3, -0.3, 0.18),
                  pieI=(0.16, 0.26, 14, 0, 8), pieD=(-0.2, -0.38, -16, 0, 66))),
    ])


def festejo():
    g = GUARDIA
    arriba = dict(cadera=(0, 0.0, 0.0), cadera_g=(-10, -2, 0), pecho=(6, -10, 0), cabeza=(0, -12, 0),
                  manoI=(0.4, 0.38, 0.08), codoI=(1, -0.2, 0.2), arma=(0.06, 1, 0.08),
                  manoD=(-0.33, -0.12, 0.14), codoD=(-1, -0.4, -0.6), pieI=(0.13, 0.3, 14, 0, 0))
    return dict(claves=[
        (0, g),
        (0.14, con(g, cadera=(0, -0.13, 0.0), pecho=(-16, 16, 0), cabeza=(0, 10, 0), manoI=(0.3, -0.2, 0.22),
                   arma=(-0.1, 0.4, 0.9))),
        (0.34, con(g, **arriba)),
        (0.44, con(g, **con(arriba, cadera=(0, -0.02, 0)))),
        (0.8, con(g, **con(arriba, cadera=(0, -0.012, 0), manoI=(0.4, 0.36, 0.08)))),
        (1.1, g),
    ])


CLIPS = {
    "Guard": respira(GUARDIA),
    "Guard_Dagger": respira(G_DAGA, 1.4),
    "Guard_Hammer": respira(G_MARTILLO, 2.0),
    "Guard_Spear": respira(G_LANZA, 1.8),
    "Guard_Bow": respira(G_ARCO, 1.9),
    "Guard_Crossbow": respira(G_BALLESTA, 1.9),
    "Guard_Staff": respira(G_BACULO, 2.0),
    "Guard_Fists": respira(G_PUNO, 1.2),
    "Block": respira(CUBRE, 1.2),
    "Slash": tajo(),
    "Slash_Back": reves(),
    "Stab": puntazo(),
    "Thrust": estocada(),
    "Smash": mazazo(),
    "Punch": jab(),
    "Punch_Cross": directo(),
    "Shoot": flechazo(),
    "Fire": virote(),
    "Cast": hechizo(),
    "Hit": golpeado(),
    "Fall": caida(),
    "Cheer": festejo(),
}
