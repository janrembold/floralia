"""Blütenbild aus Sechsecken, angelehnt an Holger Lippmann.

Aufruf: python3 gen.py [seed] [ziel.svg]
Alles besteht aus Polygonen (<path> nur mit M/L/Z): Blüten, Blütenmitten,
Umrisse und Hintergrundflächen sind Sechsecke, Äste sind spitz zulaufende
Vielecke. Kreise, Bögen und runde Linienenden kommen nicht vor.
"""
import math
import random
import sys

W, H = 2400, 1380
SEED = int(sys.argv[1]) if len(sys.argv) > 1 else 7
OUT = sys.argv[2] if len(sys.argv) > 2 else "sechsecke.svg"
rnd = random.Random(SEED)

FAMILIES = {
    "rot": ["#d91f1a", "#c21512", "#e63a2c", "#a50f10", "#cf1a20", "#e02a22", "#7d0b10"],
    "rosa": ["#ee6fa8", "#e84f98", "#f59ac0", "#f7b8cf", "#dc3f88", "#f283ac"],
    "lachs": ["#f6b49c", "#f4c7b4", "#ef9a8a", "#f9d9cc", "#f3a792", "#f7c0b8"],
    "weiss": ["#ffffff", "#fdf4f0", "#fbe6e2", "#ffffff", "#fff9f6"],
    "grau": ["#6b7173", "#8b9193", "#4d5355", "#a3a8a9"],
    "pflaume": ["#3a0a1c", "#5c1230", "#240812", "#74163a", "#8f1c34"],
}
CORES = {
    "rot": ["#4a070c", "#7d0b10", "#f2563f"],
    "rosa": ["#8c1450", "#ffffff", "#c2185b"],
    "lachs": ["#d9483f", "#ffffff", "#e8788a"],
    "weiss": ["#e05a78", "#f6b49c", "#c9d8cf"],
    "grau": ["#2f3436", "#4d5355"],
    "pflaume": ["#e63a2c", "#120308", "#f7b8cf"],
}
# Deckkraft (von, bis) der gefüllten Blätter
OPACITY = {"rot": (.66, .93), "rosa": (.42, .8), "lachs": (.4, .78),
           "weiss": (.3, .75), "grau": (.12, .34), "pflaume": (.6, .92)}
# Leicht versetzte, farbige Haarlinien
HAIRLINES = ["#3fae7a", "#7a4fd0", "#d8324a", "#3d74c4", "#c9a23a", "#b84fc0"]
INK = "#15131a"
NODES = []  # Punkte (x, y, Breite) auf den schwarzen Ästen, an denen Neues ansetzen darf


def jitter(a, amount):
    return a + rnd.uniform(-amount, amount)


def hexagon(x, y, r, rot):
    pts = []
    for k in range(6):
        a = rot + k * math.pi / 3
        pts.append(f"{x + r * math.cos(a):.1f} {y + r * math.sin(a):.1f}")
    return "M" + "L".join(pts) + "Z"


def fill(x, y, r, rot, color, op):
    return f'<path d="{hexagon(x, y, r, rot)}" fill="{color}" fill-opacity="{op:.2f}"/>'


def outline(x, y, r, rot, color, width, op):
    return (f'<path d="{hexagon(x, y, r, rot)}" fill="none" stroke="{color}" '
            f'stroke-width="{width:.2f}" stroke-opacity="{op:.2f}"/>')


def petal(out, x, y, r, rot, fam, open_):
    """Ein Blatt: gefülltes Sechseck oder nur Umriss, dazu Schattierung."""
    color = rnd.choice(FAMILIES[fam])
    lo, hi = OPACITY[fam]
    width = max(.5, min(2.4, r * .022))
    if open_:
        if fam != "grau":
            out.append(fill(x, y, r, rot, "#ffffff", rnd.uniform(.1, .4)))
        line = color if fam not in ("weiss",) else rnd.choice(["#d9808c", "#8f8a8c", "#b7a29c"])
        out.append(outline(x, y, r, rot, line, width * 1.25, .9))
    else:
        out.append(fill(x, y, r, rot, color, rnd.uniform(lo, hi)))
        if r > 9:
            # innere Facette, gibt den Flächen Tiefe
            tone = "#ffffff" if rnd.random() < .5 else rnd.choice(FAMILIES[fam])
            out.append(fill(x, y, r * rnd.uniform(.55, .82), rot, tone, rnd.uniform(.06, .2)))
        dark = {"weiss": "#8f7f80", "grau": "#3a3f41"}.get(fam, "#3d0a14")
        out.append(outline(x, y, r, rot, dark, width * .7, .5))
    if r > 13 and rnd.random() < (.6 if open_ or fam == "weiss" else .3):
        d = rnd.uniform(.8, 2.6)
        a = rnd.uniform(0, math.tau)
        out.append(outline(x + d * math.cos(a), y + d * math.sin(a), r * rnd.uniform(.99, 1.04),
                           rot, rnd.choice(HAIRLINES), width * .8, .7))


def flower(out, x, y, R, fam, open_share=.15, rot=None):
    """Sechszählige Blüte: äußerer Kranz, innerer Kranz, Mitte."""
    rot = rnd.uniform(0, math.pi / 3) if rot is None else rot
    is_open = rnd.random() < open_share
    if R < 5:
        out.append(fill(x, y, R, rot, rnd.choice(FAMILIES[fam]), .92))
        return
    rings = [(.56, .56), (.36, .33)] if R > 16 else [(.55, .54)]
    for i, (dist, size) in enumerate(rings):
        order = list(range(6))
        rnd.shuffle(order)
        for k in order:
            if rnd.random() < .1:
                continue
            a = rot + i * math.pi / 6 + k * math.pi / 3 + rnd.uniform(-.12, .12)
            d = R * dist * rnd.uniform(.82, 1.12)
            petal(out, x + d * math.cos(a), y + d * math.sin(a), R * size * rnd.uniform(.78, 1.2),
                  rot + math.pi / 6 + rnd.uniform(-.05, .05), fam,
                  is_open or rnd.random() < .12)
    core = CORES[fam]
    if R > 10:
        petal(out, x, y, R * .3, rot, fam, is_open)
        for r in (.17, .1):
            out.append(fill(x, y, R * r, rot + (math.pi / 6 if r < .15 else 0),
                            rnd.choice(core), .5 if fam == "grau" else .85))


def stem(points, w0, w1, color, op=1.0):
    """Ast als spitz zulaufendes Vieleck, kantig, ohne runde Enden."""
    n = len(points)
    left, right = [], []
    for i, (x, y) in enumerate(points):
        ax, ay = points[max(0, i - 1)]
        bx, by = points[min(n - 1, i + 1)]
        length = math.hypot(bx - ax, by - ay) or 1
        w = (w0 + (w1 - w0) * i / (n - 1)) / 2
        nx, ny = -(by - ay) / length * w, (bx - ax) / length * w
        left.append(f"{x + nx:.1f} {y + ny:.1f}")
        right.append(f"{x - nx:.1f} {y - ny:.1f}")
    return f'<path d="M{"L".join(left + right[::-1])}Z" fill="{color}" fill-opacity="{op:.2f}"/>'


def path_to(p, q, bend, steps, rough=.02):
    """Leicht geknickter Weg von p nach q mit seitlicher Wölbung."""
    (x0, y0), (x1, y1) = p, q
    dx, dy = x1 - x0, y1 - y0
    length = math.hypot(dx, dy)
    cx, cy = (x0 + x1) / 2 - dy * bend, (y0 + y1) / 2 + dx * bend
    pts = []
    for i in range(steps + 1):
        t = i / steps
        x = (1 - t) ** 2 * x0 + 2 * t * (1 - t) * cx + t * t * x1
        y = (1 - t) ** 2 * y0 + 2 * t * (1 - t) * cy + t * t * y1
        j = 0 if i in (0, steps) else length * rough
        pts.append((jitter(x, j), jitter(y, j)))
    return pts


def twig(out, tips, x, y, ang, length, w, depth, color, op=1.0):
    pts = [(x, y)]
    turn = rnd.uniform(-.1, .1)
    steps = rnd.randint(3, 5)
    for _ in range(steps):
        ang += turn + rnd.uniform(-.13, .13)
        px, py = pts[-1]
        s = length / steps * rnd.uniform(.8, 1.2)
        pts.append((px + s * math.cos(ang), py + s * math.sin(ang)))
    out.append(stem(pts, w, w * .55, color, op))
    if color == INK:
        NODES.extend((px, py, w) for px, py in pts)
    if depth == 0:
        tips.append(pts[-1])
        return
    for sign in (-1, 1):
        twig(out, tips, *pts[-1], ang + sign * rnd.uniform(.18, .55), length * rnd.uniform(.6, .85),
             w * .55, depth - 1, color, op)
    if rnd.random() < .6:
        twig(out, tips, *pts[len(pts) // 2], ang + rnd.choice((-1, 1)) * rnd.uniform(.4, .8),
             length * .55, w * .4, max(0, depth - 2), color, op)


def cluster(out, x, y, spread, fam, count, rmax, rmin=6, open_share=.15, accents=(), flat=.8):
    """Blütentraube: große Blüten hinten, kleine vorne, einzelne Akzente."""
    items = []
    base = rnd.uniform(0, math.pi / 3)  # gemeinsame Ausrichtung, damit die Sechsecke lesbar bleiben
    for _ in range(count):
        r = rmin + (rmax - rmin) * rnd.random() ** 2.6
        d = spread * abs(rnd.gauss(0, .52)) * (1 - .45 * r / rmax)
        a = rnd.uniform(0, math.tau)
        f = rnd.choice(accents) if accents and rnd.random() < .2 else fam
        items.append((r, x + d * math.cos(a), y + d * math.sin(a) * flat, f))
    items.append((rmax, x, y, fam))
    for r, fx, fy, f in sorted(items, reverse=True):
        flower(out, fx, fy, r, f, open_share, base + rnd.gauss(0, .09))


def connect(out, x, y, w, bend=None):
    """Stiel vom nächsten schwarzen Ast nach (x, y); gibt die Endrichtung zurück."""
    near = min(NODES, key=lambda n: math.hypot(n[0] - x, n[1] - y) + (60 if n[2] < 1.2 else 0))
    pts = path_to(near[:2], (x, y), rnd.choice((-.16, .16)) if bend is None else bend, 6, .014)
    out.append(stem(pts, max(w, min(near[2], w * 1.6)), w * .8, INK))
    return math.atan2(y - pts[-2][1], x - pts[-2][0])


def spray(twigs, blooms, x, y, fam, scale=1.0):
    """Feine Rispe mit kleinen Knospen, an den nächsten Ast angebunden."""
    tips = []
    ang = connect(twigs, x, y, 2.2)
    twig(twigs, tips, x, y, ang, 95 * scale, 2.2, 3, INK, .8)
    for tx, ty in tips:
        flower(blooms, tx, ty, rnd.uniform(3.5, 13) * scale, fam, .1)


# ---------------------------------------------------------------- Hintergrund
def background():
    out = ['<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">'
           '<stop offset="0" stop-color="#dde2e9"/><stop offset=".42" stop-color="#eceaea"/>'
           '<stop offset=".7" stop-color="#e8e0d8"/><stop offset="1" stop-color="#dccfc2"/>'
           '</linearGradient></defs>', f'<rect width="{W}" height="{H}" fill="url(#g)"/>']

    def cloud(x, y, spread, n, colors, r0, r1, op):
        rot = rnd.uniform(0, math.pi / 3)
        for _ in range(n):
            r = rnd.uniform(r0, r1)
            out.append(fill(rnd.gauss(x, spread), rnd.gauss(y, spread * .62), r,
                            rot + rnd.uniform(-.1, .1), rnd.choice(colors), rnd.uniform(*op)))

    for _ in range(26):  # kühle Schleier oben, warme unten
        y = rnd.uniform(0, H)
        cool = y < H * .45
        cloud(rnd.uniform(0, W), y, 130, 9, ["#cdd4de", "#d6dbe3", "#e4e8ee"] if cool
              else ["#d9ccbf", "#e6dcd2", "#efe8e1"], 40, 170, (.1, .3))
    for x, y, s in [(330, 330, 170), (760, 210, 190), (1130, 420, 150), (1560, 250, 170),
                    (2090, 420, 170), (420, 880, 170), (820, 640, 170), (1480, 700, 170),
                    (1850, 900, 190), (720, 1090, 120), (1300, 1010, 110), (2230, 1120, 110)]:
        cloud(x, y, s, 60, ["#ffffff"], 14, 100, (.35, .9))
    # helle Silhouetten von Pflanzen, weit hinten
    for x, y, a in [(1230, H + 20, -1.75), (1390, H + 20, -1.35), (560, H + 20, -1.5),
                    (1900, H + 20, -1.7), (2170, H + 20, -1.45)]:
        tips = []
        twig(out, tips, x, y, a, 270, 13, 3, "#fbf8f5", .85)
        for tx, ty in tips:
            for _ in range(3):
                flower_bg(out, jitter(tx, 22), jitter(ty, 22), rnd.uniform(9, 30))
    return out


def flower_bg(out, x, y, R):
    rot = rnd.uniform(0, 1)
    for k in range(6):
        a = rot + k * math.pi / 3
        out.append(fill(x + R * .5 * math.cos(a), y + R * .5 * math.sin(a), R * .5,
                        rot + math.pi / 6, "#ffffff", .7))
    out.append(fill(x, y, R * .16, rot, "#e6dcd2", .9))


# ------------------------------------------------------------------- Motiv
def picture():
    ink_back, far, mid, stems, front, fine = [], [], [], [], [], []

    # graue Tuschblüten im Hintergrund
    for x, y, s, n, r in [(500, 90, 130, 26, 80), (640, 230, 90, 18, 52), (330, 560, 90, 18, 66),
                          (590, 780, 70, 14, 52), (1010, 1130, 60, 14, 56), (1690, 520, 90, 16, 60)]:
        tips = []
        twig(ink_back, tips, x + rnd.uniform(-40, 40), y + s * 1.4, -math.pi / 2, s * .8, 2, 2, "#6b7173", .6)
        cluster(ink_back, x, y, s, "grau", n, r, 8, .45)

    # Hauptstamm und tragende Äste
    root, fork = (1068, H + 10), (1050, 1120)
    stems.append(stem(path_to(root, fork, .04, 4, .012), 19, 14, INK))
    fork2 = (1098, 985)
    stems.append(stem(path_to(fork, fork2, -.05, 3, .02), 12, 9, INK))
    limbs = [  # Start, Ziel, Wölbung, Breite, Teilungen
        (fork, (560, 640), .10, 12, 2), (fork, (730, 300), .07, 10, 2),
        (fork2, (1010, 420), -.08, 8.5, 2), (fork2, (1370, 330), .10, 9, 2),
        (fork2, (1720, 760), -.10, 9, 2), (fork2, (1660, 400), .06, 7, 2),
        ((840, 905), (330, 800), .12, 6.5, 2), ((1370, 830), (2010, 560), -.09, 6, 2),
        ((830, 560), (520, 330), .1, 5, 1), ((1250, 700), (1200, 180), .1, 5, 1),
    ]
    tips, drawn = [], []
    NODES.extend([(*fork, 12), (*fork2, 9)])
    for p, q, bend, w, depth in limbs:
        if NODES:  # Ansatz genau auf einen vorhandenen Ast legen
            p = min(NODES, key=lambda k: math.hypot(k[0] - p[0], k[1] - p[1]))[:2]
        pts = path_to(p, q, bend, 8, .009)
        stems.append(stem(pts, w, w * .42, INK))
        drawn.append((pts, w, w * .42))
        NODES.extend((px, py, w * .7) for px, py in pts)
        a = math.atan2(q[1] - pts[-2][1], q[0] - pts[-2][0])
        for s in (-.42, .05, .45):
            twig(stems, tips, *q, a + s + rnd.uniform(-.1, .1), 125, w * .4, depth, INK)
        for i in (3, 4, 5, 6):
            if rnd.random() < .8:
                twig(stems, tips, *pts[i], a + rnd.choice((-1, 1)) * rnd.uniform(.45, .85), 105,
                     w * .34, 1, INK)
    # Äste, die vom Rand hereinragen
    for p, q, bend, w in [((1790, -20), (1610, 330), .12, 8), ((2060, -20), (1660, 210), -.1, 6),
                          ((W + 20, 640), (1930, 700), .08, 6), ((-20, 610), (330, 700), -.1, 6),
                          ((2010, H + 20), (1960, 1000), -.12, 9), ((-20, 80), (300, 250), .12, 6),
                          ((W + 20, 1010), (2190, 1130), .1, 5), ((-20, 1000), (190, 1090), -.1, 5)]:
        pts = path_to(p, q, bend, 7, .012)
        stems.append(stem(pts, w, w * .45, INK))
        drawn.append((pts, w, w * .45))
        NODES.extend((px, py, w * .7) for px, py in pts)
        a = math.atan2(q[1] - pts[-2][1], q[0] - pts[-2][0])
        for s in (-.4, .4):
            twig(stems, tips, *q, a + s, 110, w * .4, 2, INK)
        twig(stems, tips, *pts[3], a - .7, 100, w * .35, 1, INK)

    # helle und zarte Trauben hinter den Ästen
    for x, y, s, n, r, fam, o in [
        (2130, 190, 150, 34, 92, "weiss", .75), (1960, 420, 150, 38, 84, "weiss", .7),
        (1720, 640, 160, 46, 56, "weiss", .55), (1430, 180, 120, 30, 66, "weiss", .6),
        (820, 420, 140, 40, 52, "weiss", .5), (430, 420, 130, 34, 60, "weiss", .55),
        (230, 960, 120, 26, 74, "weiss", .7), (1500, 930, 100, 30, 38, "weiss", .5),
        (2080, 60, 130, 26, 84, "lachs", .2), (1840, 330, 130, 34, 60, "lachs", .2),
        (2210, 760, 130, 30, 70, "lachs", .2), (330, 240, 110, 24, 78, "lachs", .2),
        (1060, 560, 110, 22, 62, "lachs", .2), (1960, 800, 150, 40, 56, "lachs", .25),
        (1590, 260, 130, 26, 62, "rosa", .1), (1840, 560, 130, 30, 66, "rosa", .1),
        (960, 280, 130, 26, 60, "rosa", .1), (1570, 740, 120, 24, 78, "rosa", .1),
        (620, 480, 110, 24, 52, "lachs", .2)]:
        cluster(far if fam == "weiss" else mid, x, y, s, fam, n, r, 7, o,
                ("rosa", "weiss") if fam == "lachs" else ("lachs",))

    # kräftige Trauben vor den Ästen
    for x, y, s, n, r, fam, acc in [
        (1770, 930, 135, 40, 138, "rot", ("pflaume",)),       # Hauptblüte
        (1590, 1010, 60, 16, 62, "rot", ()), (1940, 1090, 70, 18, 66, "rot", ()),
        (1400, 470, 150, 58, 76, "rot", ("pflaume",)), (1250, 360, 90, 30, 50, "rot", ("rosa",)),
        (700, 160, 120, 40, 74, "rot", ("pflaume",)), (860, 60, 80, 20, 78, "rot", ()),
        (590, 330, 80, 24, 56, "rot", ("lachs",)), (1130, 200, 75, 20, 58, "rosa", ("weiss",)),
        (2330, 60, 80, 24, 52, "rot", ("pflaume",)), (2250, 560, 90, 34, 40, "rot", ("lachs", "rosa")),
        (980, 130, 110, 26, 96, "rosa", ("lachs", "pflaume")), (2390, 420, 90, 24, 96, "rosa", ()),
        (110, 820, 100, 24, 122, "rosa", ("lachs", "weiss")), (40, 560, 80, 20, 84, "rosa", ("rot",)),
        (190, 1110, 85, 34, 54, "pflaume", ("lachs",)), (860, 830, 42, 9, 44, "rosa", ()),
        (1370, 1180, 52, 14, 44, "rosa", ("lachs",)), (1590, 1230, 60, 16, 60, "rosa", ()),
        (940, 1190, 55, 22, 28, "rot", ("rosa",)), (2080, 640, 70, 20, 44, "rosa", ("rot",))]:
        cluster(front, x, y, s, fam, n, r, 6, .06, acc)

    # frei hängende Trauben an den nächsten Ast binden
    for x, y in [(1590, 1230), (1370, 1180), (1940, 1090), (1590, 1010), (940, 1190), (860, 830), (1130, 200)]:
        connect(stems, x, y, 3)

    # Blüten an den Zweigspitzen: Farbe folgt der nächsten Region
    regions = [(1400, 450, "rot"), (700, 200, "rot"), (980, 200, "rosa"), (1770, 930, "lachs"),
               (1700, 600, "weiss"), (2100, 300, "weiss"), (400, 350, "weiss"), (300, 750, "lachs"),
               (560, 640, "grau"), (2250, 600, "rot"), (900, 520, "lachs"), (1180, 250, "rosa")]
    for tx, ty in tips:
        fam = min(regions, key=lambda g: (g[0] - tx) ** 2 + (g[1] - ty) ** 2)[2]
        if rnd.random() < .25:
            fam = rnd.choice(["rosa", "lachs", "rot"])
        for _ in range(rnd.randint(1, 3)):
            flower(mid if fam in ("weiss", "grau") else front, jitter(tx, 16), jitter(ty, 16),
                   7 + 26 * rnd.random() ** 2, fam, .4 if fam == "weiss" else .1)

    # feine Rispen, rechts unten dicht wie Gestrüpp
    for _ in range(9):
        spray(fine, front, jitter(2160, 150), jitter(1190, 90),
              rnd.choice(["rot", "pflaume", "rosa", "rot"]), rnd.uniform(.6, 1))
    for x, y, fam in [(720, 1010, "weiss"), (800, 1090, "rot"), (450, 1040, "rot"), (1340, 990, "rosa"),
                      (1690, 1200, "rot"), (330, 960, "weiss"), (1240, 1090, "lachs"), (560, 960, "rosa")]:
        spray(fine, front, x, y, fam, .9)

    # Teilstücke der Äste laufen vor den Blüten weiter
    over = []
    for index, first in [(1, 4), (3, 3), (4, 3), (7, 2), (10, 0), (12, 0), (0, 4)]:
        pts, w0, w1 = drawn[index]
        n = len(pts) - 1
        over.append(stem(pts[first:], w0 + (w1 - w0) * first / n, w1, INK))
    return ink_back + far + mid + stems + fine + front + over


body = background() + picture()
with open(OUT, "w", encoding="utf-8") as f:
    f.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">\n'
            f'<title>Blütenbild aus Sechsecken, Seed {SEED}</title>\n' + "\n".join(body) + "\n</svg>\n")
print(OUT, len(body), "Elemente")
