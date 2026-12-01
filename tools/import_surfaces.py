"""Prepare the three CC0 scanned materials used by the workbench. Runtime reads local WebP files."""
import hashlib
import io
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen

from PIL import Image, ImageOps

DEST = Path(__file__).resolve().parents[1] / 'frontend/public/materials'
SOURCES = {'joinery': 'wood_table_001', 'linen': 'rough_linen', 'honed-stone': 'marble_01'}


def read(url):
    with urlopen(Request(url, headers={'User-Agent': 'Qiju-course-materials/1.0'}), timeout=45) as response:
        return response.read()


def prepare(name):
    manifest = json.loads(read('https://api.polyhaven.com/files/' + SOURCES[name]))
    for field, suffix in [('Diffuse', ''), ('nor_gl', '-normal'), ('Rough', '-rough')]:
        info = manifest[field]['1k']['png']
        source = read(info['url'])
        if len(source) != info['size'] or hashlib.md5(source).hexdigest() != info['md5']:
            raise ValueError('Material download did not match its manifest: ' + name)
        image = Image.open(io.BytesIO(source)).convert('RGB').resize((512,512), Image.Resampling.LANCZOS)
        if field == 'Diffuse':
            # Retain the real grain and weave. Room-specific stains and dyes are applied in Three.js.
            grey = ImageOps.autocontrast(ImageOps.grayscale(image), cutoff=1)
            floor = {'joinery': 203, 'linen': 157, 'honed-stone': 177}[name]
            image = grey.point(lambda v: round(floor + (255-floor)*v/255)).convert('RGB')
        elif field == 'Rough':
            grey = ImageOps.grayscale(image)
            # Keep the finish's variation inside the plausible range for sealed wood, cotton or stone.
            base, span = {'joinery': (85,123), 'linen': (178,71), 'honed-stone': (80,94)}[name]
            image = ImageOps.autocontrast(grey, cutoff=1).point(lambda v: round(base+span*v/255))
        image.save(DEST / (name+suffix+'.webp'), 'WEBP', quality=91 if field=='nor_gl' else 86, method=6)
    print('Prepared', name, flush=True)


if __name__ == '__main__':
    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(prepare, SOURCES))
