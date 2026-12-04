"""Test trailer for Runa's Chapter Zero, built from game screenshots in the night look."""
from engine import BigText, Counter, Film, Print, Route

ICE = (150, 210, 240)
XS = [-6600, -2200, 2200, 6600]
PW = 3400


def build_film(doc):
    L, E, W = doc.L, doc.E, doc.W
    film = Film(doc.duration, fps=30, look="night")

    # 1  title
    film.add(BigText("HYPERBOREA", 0, -2900, 900, L(1) + 0.2, type_on=0.8))

    # 2-5  one screenshot per line, left to right, joined by routes
    shots = [("P01", 2, "ARRIVAL"), ("P02", 3, "THE SLEEPING COLOSSUS"), ("P03", 4, "THE TOWER OF BABEL"), ("P04", 5, "FLOOR FIVE")]
    for (key, line, label), x in zip(shots, XS):
        film.add(Print(key, x, 0, PW, rot=-1.5 if line % 2 else 1.5, t_in=L(line) + 0.05, pin=False, label=label, label_rgb=(40, 110, 150)))
    for a, b, line in zip(XS, XS[1:], (3, 4, 5)):
        film.add(Route((a + PW / 2 + 150, -300), (b - PW / 2 - 150, -300), t_in=L(line) - 0.3, dur=0.5, bend=-0.25, width=22, rgb=ICE))
    film.add(Counter(XS[0], 2300, 520, 4, W(2, "Four") - 0.1, dur=0.8, suffix=" KM", rgb=ICE))
    film.add(Counter(XS[2], 2300, 520, 7, W(4, "seven") - 0.1, dur=0.8, caption="FLOORS", rgb=ICE))
    film.add(BigText("CLIMB IT", 0, 3600, 700, W(5, "Climb") - 0.1, rgb=ICE, type_on=0.4))

    # camera: title, then each screenshot as its line starts, then the whole board
    film.shot(0.0, 0, -2800, 0.5)
    for (key, line, label), x in zip(shots, XS):
        film.shot(L(line) + 0.4, x, 300, 0.55, rot=-0.5 if line % 2 else 0.5)
        film.shot(E(line) - 0.1, x + 120, 400, 0.5)
    film.shot(film.duration, 0, 300, 0.19, radius=20000, strength=0.1)
    return film
