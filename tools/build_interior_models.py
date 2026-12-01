"""Build the original chaise and plants at their physical sizes, including catalogue art."""
from math import cos, pi, sin

from build_accents import Mesh


def loft(mesh, rings, colours, bottom, top):
    mesh.faces.append((rings[0], bottom))
    for low, high, colour in zip(rings, rings[1:], colours):
        for i in range(len(low)):
            j = (i + 1) % len(low)
            mesh.faces.append(([low[i], high[i], high[j], low[j]], colour))
    mesh.faces.append((rings[-1][::-1], top))


def rounded_outline(w, d, radius):
    points = []
    for k, (sx, sz) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for step in range(5):
            angle = (k + step / 4) * pi / 2
            points.append((sx * (w / 2 - radius) + radius * cos(angle),
                           sz * (d / 2 - radius) + radius * sin(angle)))
    return points


def cushion(mesh, x, z, w, d, y, h, colour, trim, lean=0):
    # Narrow welt below the crown, with a softer shoulder above the seam.
    radius = min(w * .22, d * .24, .10)
    rings = []
    for level, inset in ((0, .032), (.17, .008), (.64, 0), (.655, .001), (.83, .010), (1, .038)):
        outline = rounded_outline(w - 2*inset, d - 2*inset, max(.008, radius - inset))
        rings.append([(x + a, y + h*level, z + b + level*lean) for a, b in outline])
    loft(mesh, rings, [colour, colour, trim, colour, colour], trim, colour)


def round_ring(x, y, z, r, n=24):
    return [(x + r*cos(i*2*pi/n), y, z + r*sin(i*2*pi/n)) for i in range(n)]


def chaise():
    mesh = Mesh()
    for x, z in ((-1.16, .62), (1.16, .62), (1.16, -.16), (-1.02, -.64), (-.42, -.64)):
        loft(mesh, [round_ring(x, 0, z, .034, 12), round_ring(x, .125, z, .046, 12)],
             ['786652'], '685541', '786652')
    cushion(mesh, 0, .25, 2.62, 1.01, .10, .16, '62765E', '526951')
    cushion(mesh, -.85, -.37, .84, .78, .10, .16, '62765E', '526951')
    for x in (-.82, 0, .82):
        long = x < -.8
        cushion(mesh, x, -.065 if long else .185, .806, 1.40 if long else .90,
                .245, .159, '899883', '697E68')
        cushion(mesh, x, .525, .808, .23, .38, .505, '849780', '657A64', lean=.074)
    for x in (-1.238, 1.238):
        cushion(mesh, x, .245, .165, 1.025, .22, .395, '778B73', '62795F')
    return mesh


def pot(mesh, radius, height, body, lip):
    # A curved foot, rounded rim and recessed soil remain visible between leaves.
    profile = ((.04, 0), (.68, .01), (.73, .08), (.88, .18), (1, .84),
               (1.02, .92), (1, .98), (.93, 1), (.88, .97), (.86, .89))
    rings = [round_ring(0, height*y, 0, radius*r) for r, y in profile]
    loft(mesh, rings, [body, body, body, body, lip, lip, lip, body, body], body, '51483C')


def blade(mesh, start, angle, spread, rise, bend, width, colours, twist=0):
    x, y, z = start
    a = (cos(angle), sin(angle))
    rows = []
    for i in range(7):
        u = i / 6
        # Curved midrib and folded halves catch different amounts of daylight.
        wave = sin(pi*u)
        r = spread*u
        b = angle + twist*u
        half = width*(.018 + .982*wave**.78)
        px, py, pz = x + r*a[0], y + rise*u + bend*wave, z + r*a[1]
        rows.append([(px - half*sin(b), py, pz + half*cos(b)),
                     (px, py + half*.32, pz),
                     (px + half*sin(b), py, pz - half*cos(b))])
    for last, row in zip(rows, rows[1:]):
        for j, colour in enumerate(colours):
            mesh.faces.append(([last[j], row[j], row[j+1], last[j+1]], colour))


def floor_plant():
    mesh = Mesh()
    pot(mesh, .205, .36, 'B87F65', 'C49373')
    for i in range(19):
        k = i % 3
        angle = i * 2.39996
        start = (.075*cos(angle), .31, .075*sin(angle))
        blade(mesh, start, angle, (.245, .18, .09)[k], (.51, .68, .83)[k] + .04*sin(i*2),
              .085, (.055, .050, .047)[k], ('667E54', '8E9D67') if i%4 else ('557353', '788E60'), twist=.38)
    return mesh


def fern():
    mesh = Mesh()
    pot(mesh, .090, .15, 'BAAB8D', 'D1C2A6')
    for i in range(10):
        a = i*2.39996
        radius = .13 + .045*cos(i)
        def rachis(t):
            return (radius*t*cos(a), .134 + (.135+.024*sin(i))*t + .095*sin(pi*t), radius*t*sin(a))
        for j in range(6):
            t = (j + 1)/8
            here = rachis(t)
            size = .050*(1-.64*t)
            for side in (-1, 1):
                blade(mesh, here, a + side*(.94-.30*t), size, .016, .009, size*.21,
                      ('456D50', '6E8C5D') if i%3 else ('537653', '849B67'))
        blade(mesh, rachis(0), a, radius, rachis(1)[1]-.134, .095, .004, ('688153', '688153'))
    return mesh


def rosette():
    mesh = Mesh()
    pot(mesh, .089, .12, 'B19374', 'C7AD88')
    for i in range(28):
        ring = i//10
        blade(mesh, (0,.111+.014*ring,0), i*2.39996, (.112,.080,.046)[ring],
              (.054,.084,.118)[ring], .025, (.037,.030,.025)[ring],
              ('779686','A4B39C') if i%4 else ('698A7F','95A893'), twist=.12)
    return mesh


def sprig():
    mesh = Mesh()
    pot(mesh, .092, .155, '99745D', 'B58C70')
    for i in range(5):
        a = i*2.39996
        height = .16+.032*cos(i*1.9)
        spread = .052+.018*sin(i)
        blade(mesh, (0,.14,0), a, spread, height, .012, .004, ('67704B','67704B'))
        for j in range(1,5):
            t = j/4
            at = (spread*t*cos(a), .14+t*height+.012*sin(pi*t), spread*t*sin(a))
            blade(mesh, at, a+(-1)**j*.82, .065*(1.2-.40*t), .027, .019, .023,
                  ('456D50','789369') if i%2 else ('5A795A','88A175'), twist=.36)
    return mesh


if __name__ == '__main__':
    # Retain stable public asset URLs for previously saved layouts and backups.
    for make, name in [(chaise,'loungeSofaLong'), (floor_plant,'pottedPlant'), (fern,'plantSmall1'),
                       (rosette,'plantSmall2'), (sprig,'plantSmall3')]:
        make().write(name, front=-1 if make is chaise else 1)
