"""Convert the selected CC0 Kenney Furniture Kit OBJ meshes and swatches into offline web assets."""
import argparse
import colorsys
import io
import json
import math
import struct
import zipfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]


def linear(channel):
    return channel / 12.92 if channel <= .04045 else ((channel + .055) / 1.055) ** 2.4


# One fabric colour can differ between catalog models while shared wooden frames keep their original finish.
FABRIC = {
    'loungeSofa':'587b68', 'loungeSofaCorner':'70877b', 'loungeSofaOttoman':'a98263',
    'loungeChairRelax':'9c6550', 'bedDouble':'6e8c9a', 'bedSingle':'8594ac', 'bedBunk':'788fa0',
    'rugRectangle':'b9a88a', 'rugRound':'9aab99', 'chairDesk':'687f85', 'benchCushion':'899578',
    'chairCushion':'ad7653', 'loungeSofaLong':'778c78', 'tableCloth':'bdac8f',
    'pillow':'af7257', 'pillowLong':'688f87', 'rugRounded':'9d7665',
    'benchCushionLow':'718e90',
}


def swatch(asset):
    value=FABRIC.get(asset)
    return [int(value[i:i+2],16)/255 for i in (0,2,4)] if value else None


def thumbnail(img, tint):
    if not tint:
        return img
    pixels=[]
    for r,g,b,a in img.getdata():
        hue,sat,_=colorsys.rgb_to_hsv(r/255,g/255,b/255)
        if a and .015<hue<.075 and sat>.34 and r>g*1.38:
            luminosity=max(.12,min(1.25,r/228))
            pixels.append((*[min(255,round(c*255*luminosity)) for c in tint],a))
        else:
            pixels.append((r,g,b,a))
    img.putdata(pixels)
    return img


def glb(obj, mtl, tint, credit='Kenney.nl (CC0)'):
    materials = {}
    for line in mtl.splitlines():
        words = line.split()
        if not words:
            continue
        if words[0] == 'newmtl':
            material = words[1]
        elif words[0] == 'Kd':
            rgb=[float(c) for c in words[1:4]]
            if tint and material in ('carpet','carpetDarker'):
                rgb=[c*(.8 if material=='carpetDarker' else 1) for c in tint]
            materials[material]=[linear(c) for c in rgb]
    vertices, normals, triangles = [], [], []
    material = None
    for line in obj.splitlines():
        fields = line.split()
        if not fields:
            continue
        if fields[0] == 'v':
            vertices.append(tuple(map(float, fields[1:4])))
        elif fields[0] == 'vn':
            normals.append(tuple(map(float, fields[1:4])))
        elif fields[0] == 'usemtl':
            material = fields[1]
        elif fields[0] == 'f':
            face = [part.split('/') for part in fields[1:]]
            for j in range(1, len(face)-1):
                triangles.extend((int(v[0])-1, int(v[2])-1, material) for v in (face[0], face[j], face[j+1]))
    lo, hi = [min(d) for d in zip(*vertices)], [max(d) for d in zip(*vertices)]
    size = [max(b-a, .001) for a, b in zip(lo, hi)]
    pos, norm, colors = [], [], []
    for v, n, mat in triangles:
        pos.extend((vertices[v][a]-lo[a])/size[a] - (.5 if a != 1 else 0) for a in range(3))
        adjusted = [normals[n][a]*size[a] for a in range(3)]
        length = math.hypot(*adjusted) or 1
        norm.extend(x/length for x in adjusted)
        colors.extend(materials[mat])
    buffers, views, accessors = bytearray(), [], []
    for values in (pos, norm, colors):
        packed = struct.pack('<' + 'f'*len(values), *values)
        index = len(views)
        views.append({'buffer':0,'byteOffset':len(buffers),'byteLength':len(packed),'target':34962})
        accessors.append({'bufferView':index,'componentType':5126,'count':len(values)//3,'type':'VEC3'})
        buffers.extend(packed)
    accessors[0].update(min=[-.5,0,-.5], max=[.5,1,.5])
    data = {'asset':{'version':'2.0','copyright':credit},'scene':0,'scenes':[{'nodes':[0]}],
            'nodes':[{'mesh':0}],'meshes':[{'primitives':[{'attributes':{'POSITION':0,'NORMAL':1,'COLOR_0':2},'material':0}]}],
            'materials':[{'pbrMetallicRoughness':{'metallicFactor':0,'roughnessFactor':.82}}],
            'buffers':[{'byteLength':len(buffers)}],'bufferViews':views,'accessors':accessors}
    chars = json.dumps(data,separators=(',',':')).encode()
    chars += b' ' * (-len(chars)%4)
    return (struct.pack('<4sII',b'glTF',2,28+len(chars)+len(buffers)) +
            struct.pack('<I4s',len(chars),b'JSON') + chars + struct.pack('<I4s',len(buffers),b'BIN\0') + buffers)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    args = parser.parse_args()
    dst = ROOT/'frontend/public/models'
    dst.mkdir(parents=True,exist_ok=True)
    types = json.loads((ROOT/'config/types.json').read_text(encoding='utf-8'))
    assets = sorted({t['model']['asset'] for t in types if 'asset' in t['model'] and t['model'].get('source','kenney')=='kenney'})
    with zipfile.ZipFile(args.archive) as archive:
        for asset in assets:
            source = 'Models/'+asset
            mesh = glb(archive.read(source+'.obj').decode(),archive.read(source+'.mtl').decode(),swatch(asset))
            (dst/(asset+'.glb')).write_bytes(mesh)
            with Image.open(io.BytesIO(archive.read('Isometric/'+asset+'_SE.png'))) as img:
                img = thumbnail(img.convert('RGBA'),swatch(asset))
                img = img.crop(img.getbbox())
                img.thumbnail((144,120), Image.Resampling.LANCZOS)
                img.save(dst/(asset+'.webp'),'WEBP',quality=88,method=6)
        (dst/'Kenney-LICENSE.txt').write_bytes(archive.read('License.txt'))
    print(f'Imported {len(assets)} unique models and thumbnails.')
