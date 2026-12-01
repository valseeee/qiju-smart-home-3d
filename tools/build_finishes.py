
"""Generate tileable floor textures from the room finish catalog (requires Pillow)."""
import json
from math import cos, pi, sin
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
SIZE = 640


def rgb(value):
    return tuple(bytes.fromhex(value[1:]))


def tint(colour, shift):
    return tuple(max(0,min(255,round(v+shift))) for v in colour)


def board(draw, box, base, rng, vertical=False):
    x,y,w,h=box
    colour=tint(base,rng.uniform(-6,6))
    draw.rectangle((x,y,x+w-1,y+h-1),fill=colour)
    length,breadth=(h,w) if vertical else (w,h)
    for _ in range(round(length*breadth/129)):
        a=rng.uniform(0,length); end=min(length-1,a+rng.uniform(length*.05,length*.64))
        b=rng.uniform(2,breadth-2); bend=rng.uniform(-1.2,1.2)
        points=[]
        for step in range(7):
            u=a+(end-a)*step/6
            v=b+bend*sin(step*pi/6)
            points.append((x+v,y+u) if vertical else (x+u,y+v))
        draw.line(points,fill=tint(colour,rng.uniform(-16,8)))
    draw.line([(x,y+h-1),(x+w-1,y+h-1),(x+w-1,y)],fill=tint(colour,-15))


def finish_texture(f):
    pattern=f['pattern']; base=rgb(f['base']); rng=Random(f['id'])
    image=Image.new('RGB',(SIZE,SIZE),base); ink=ImageDraw.Draw(image)
    if pattern=='plank':
        height=SIZE//10
        for row in range(10):
            shift=[0,200,406,98,306][row%5]
            # Draw each row on its own tile and wrap its staggered butt joint.
            plank=Image.new('RGB',(SIZE,height)); row_ink=ImageDraw.Draw(plank)
            board(row_ink,(0,0,SIZE,height),base,rng)
            image.paste(plank.crop((shift,0,SIZE,height)),(0,row*height))
            if shift: image.paste(plank.crop((0,0,shift,height)),(SIZE-shift,row*height))
    elif pattern=='parquet':
        span=SIZE//4
        for j in range(4):
            for i in range(4):
                vertical=(i+j)%2==0
                for k in range(4):
                    x=i*span+(k*span//4 if vertical else 0); y=j*span+(0 if vertical else k*span//4)
                    board(ink,(x,y,span//4 if vertical else span,span if vertical else span//4),base,rng,vertical)
    else:
        for j in range(2):
            for i in range(2):
                ink.rectangle((i*SIZE//2,j*SIZE//2,(i+1)*SIZE//2-1,(j+1)*SIZE//2-1),fill=tint(base,rng.uniform(-3,3)))
        for _ in range(24000):
            x,y=rng.randrange(SIZE),rng.randrange(SIZE)
            ink.point((x,y),fill=tint(base,rng.uniform(-11,10)))
        if pattern=='terrazzo':
            colours=['#e4dfc9','#849e94','#d2ae95','#789088','#ced6c6']
            for _ in range(1450):
                x,y=rng.uniform(0,SIZE),rng.uniform(0,SIZE)
                size=rng.uniform(.7,3.3); angle=rng.random()*pi
                points=[(x+cos(angle+k*2*pi/5)*size*rng.uniform(.5,1.3),y+sin(angle+k*2*pi/5)*size) for k in range(5)]
                colour=rgb(rng.choice(colours))
                for dx in ([0,SIZE] if x<5 else [0,-SIZE] if x>SIZE-5 else [0]):
                    for dy in ([0,SIZE] if y<5 else [0,-SIZE] if y>SIZE-5 else [0]):
                        ink.polygon([(a+dx,b+dy) for a,b in points],fill=colour)
        else:
            for _ in range(290):
                x,y=rng.randrange(SIZE),rng.randrange(SIZE)
                ink.line((x,y,x+rng.randrange(2,13),y+rng.randrange(0,3)),fill=tint(base,rng.uniform(-11,8)),width=1)
        for i in (0,SIZE//2):
            ink.line((i,0,i,SIZE),fill=tint(base,-25),width=2)
            ink.line((0,i,SIZE,i),fill=tint(base,-25),width=2)
    return image


def surface_texture(kind):
    """Neutral, wrapping detail maps. The renderer supplies each material's colour."""
    size=256
    image=Image.new('RGB',(size,size))
    pixels=image.load()
    rng=Random('qiju-'+kind)
    for y in range(size):
        for x in range(size):
            u,v=x/size,y/size
            if kind=='joinery':
                # Flat-cut grain has broad annual rings with finer fibres laid along them.
                flow=v*12+.24*sin(2*pi*u)+.13*sin(2*pi*(2*u+v))
                ring=(.5+.5*cos(2*pi*flow))**6
                shade=241-21*ring+3*sin(2*pi*(v*92+.42*sin(2*pi*u)))+rng.uniform(-3,3)
            elif kind=='linen':
                warp=cos(2*pi*x/4); weft=cos(2*pi*y/4)
                shade=239+5*warp+4*weft+3*warp*weft+rng.uniform(-3,3)
            else:
                shade=244+2*sin(2*pi*(u+v))+2*cos(2*pi*(u*4-v*3))+rng.uniform(-4,4)
            level=round(max(0,min(255,shade)))
            pixels[x,y]=(level,level,level)
    if kind=='glazed-tile':
        ink=ImageDraw.Draw(image)
        # Each tile in a 0.64 m repeat measures 8 x 32 cm.
        for j in range(2):
            for i in range(8):
                x,y=i*32,j*128
                amount=rng.uniform(-6,4)
                ink.rectangle((x+2,y+2,x+30,y+126),fill=tint((243,243,243),amount))
                ink.line((x,y+127,x+31,y+127),fill=(194,194,194))
                ink.line((x+31,y,x+31,y+127),fill=(194,194,194))
    return image


if __name__=='__main__':
    folder=ROOT/'frontend/public/materials'; folder.mkdir(exist_ok=True)
    for finish in json.loads((ROOT/'config/finishes.json').read_text(encoding='utf-8')):
        finish_texture(finish).save(folder/(finish['id']+'.webp'),'WEBP',quality=91,method=6)
    for kind in ('joinery','linen','glazed-tile'):
        surface_texture(kind).save(folder/(kind+'.webp'),'WEBP',quality=92,method=6)
