
"""Build two original wall pieces and their isometric catalogue thumbnails."""
from math import cos, hypot, pi, sin
from pathlib import Path

from PIL import Image, ImageDraw

from import_furniture import glb

OUT = Path(__file__).resolve().parents[1] / 'frontend/public/models'


class Mesh:
    def __init__(self):
        self.faces = []

    def extrude(self, outline, back, front, colour):
        # Outlines are convex and counterclockwise as viewed from the room.
        rear = [(x, y, back) for x, y in outline]
        face = [(x, y, front) for x, y in outline]
        self.faces.extend([(face, colour), (rear[::-1], colour)])
        for i in range(len(face)):
            j = (i + 1) % len(face)
            self.faces.append(([rear[i], rear[j], face[j], face[i]], colour))

    def rectangle(self, x, y, width, height, back, front, colour):
        self.extrude([(x, y), (x+width, y), (x+width, y+height), (x, y+height)], back, front, colour)

    def write(self, name, front=1):
        obj, mtl, projected = [], [], []
        colours = sorted({colour for _, colour in self.faces})
        for colour in colours:
            rgb = [int(colour[i:i+2], 16)/255 for i in (0, 2, 4)]
            mtl.extend(['newmtl c'+colour, 'Kd '+' '.join(str(v) for v in rgb)])
        start = 1
        for i, (face, colour) in enumerate(self.faces, 1):
            a,b,c = face[:3]
            u = [p-q for p,q in zip(b,a)]
            v = [p-q for p,q in zip(c,a)]
            n = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]
            length = hypot(*n)
            if not length:
                raise ValueError('Degenerate model face')
            n = [x/length for x in n]
            obj.extend('v '+' '.join(map(str, pt)) for pt in face)
            obj.extend(['vn '+' '.join(map(str, n)), 'usemtl c'+colour,
                        'f '+' '.join(f'{j}//{i}' for j in range(start, start+len(face)))])
            start += len(face)
            xy = [(front*(.94*x-.34*z), -.94*y+front*(.12*x+.32*z)) for x,y,z in face]
            depth = sum(.32*y+front*(.34*x+.90*z) for x,y,z in face)/len(face)
            shade = .78+.22*max(0,.48*n[1]+front*(-.28*n[0]+.83*n[2]))
            rgba = tuple(round(int(colour[k:k+2],16)*shade) for k in (0,2,4))+(255,)
            projected.append((depth,xy,rgba))
        (OUT/(name+'.glb')).write_bytes(glb('\n'.join(obj),'\n'.join(mtl),None,'Original geometry by the Qiju project'))
        points = [p for _,face,_ in projected for p in face]
        x0,y0 = map(min,zip(*points))
        x1,y1 = map(max,zip(*points))
        scale = min(520/(x1-x0),440/(y1-y0))
        image = Image.new('RGBA',(560,480))
        draw = ImageDraw.Draw(image)
        for _,face,colour in sorted(projected,key=lambda p:p[0]):
            draw.polygon([(16+(x-x0)*scale,16+(y-y0)*scale) for x,y in face],fill=colour)
        image = image.crop(image.getbbox())
        image.thumbnail((144,120),Image.Resampling.LANCZOS)
        image.save(OUT/(name+'.webp'),'WEBP',quality=92,method=6)


def landscape():
    mesh = Mesh()
    width, height = .53,.77
    for panel in range(3):
        x = .61*panel
        mesh.rectangle(x,0,width,height,0,.024,'715443')
        mesh.rectangle(x+.014,.014,width-.028,height-.028,.024,.03,'E4D7BA')
        for level, (colour, base, amplitude) in enumerate([('B67D61',.38,.105),('788C7A',.27,.09),('496F6B',.17,.055)]):
            left,right = x+.039,x+width-.039
            def ridge(p):
                return base+amplitude*sin(p*4.1+level*1.8)+.035*cos(p*8.2+level)
            for strip in range(10):
                a,b = left+(right-left)*strip/10,left+(right-left)*(strip+1)/10
                mesh.extrude([(a,.038),(b,.038),(b,ridge(b)),(a,ridge(a))],
                             .031+level*.007,.037+level*.007,colour)
        if panel==1:
            sun = [(x+.31+.084*cos(i*2*pi/36),.57+.084*sin(i*2*pi/36)) for i in range(36)]
            mesh.extrude(sun,.031,.042,'C28F55')
    return mesh


def arch(width, base, crown):
    r = width/2
    return [(-r,base),(r,base)]+[(r*cos(i*pi/40),crown+r*sin(i*pi/40)) for i in range(41)]


def mirror():
    mesh = Mesh()
    mesh.extrude(arch(.64,0,1.16),0,.045,'705943')
    mesh.extrude(arch(.607,.017,1.16),.045,.054,'C49E6E')
    mesh.extrude(arch(.575,.035,1.16),.054,.058,'9FB8B5')
    mesh.extrude([(-.20,.11),(-.16,.11),(.18,1.24),(.14,1.26)],.058,.059,'C3D5D1')
    return mesh


if __name__=='__main__':
    landscape().write('qijuTerraRelief')
    mirror().write('qijuArchMirror')
