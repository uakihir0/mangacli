from pathlib import Path
import hashlib
import json
import math
import sys

import pymupdf
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parent
out = root / (sys.argv[1] if len(sys.argv) > 1 else 'out/editor-a722b86')
out.mkdir(exist_ok=True)
for folder in ['pdf', 'pages', 'panels', 'tiles']:
    (out / folder).mkdir(exist_ok=True)
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
pdf = root / 'out/hamidashi.pdf'
doc = pymupdf.open(pdf)
assert len(doc) == 19
pdf_images = []
for i, page in enumerate(doc, 1):
    pix = page.get_pixmap(dpi=150, alpha=False)
    path = out / 'pdf' / f'page-{i:02}.png'
    pix.save(path)
    pdf_images.append(Image.open(path).convert('RGB'))
layout = json.loads((root / 'out/web/manga.layout.json').read_text())
revision = sys.argv[2] if len(sys.argv) > 2 else 'a722b867ada4ee62aca3fbf55fc3cc2b078793ae'
manifest = {'baseline': revision, 'pdf': {'path': 'out/hamidashi.pdf', 'sha256': sha(pdf)}, 'pages': [], 'panels': []}
for n in range(1, 21):
    src = root / 'out/print' / f'manga-{n:03}.png'
    im = Image.open(src)
    assert im.size == (4441, 6213) and im.mode == '1'
    assert all(abs(d - 600) < .01 for d in im.info['dpi'])
    p = n if n < 15 else n - 1
    web = pdf_images[p - 1]
    if n in [14, 15]:
        w, h = web.size
        web = web.crop((w // 2, 0, w, h) if n == 14 else (0, 0, w // 2, h))
    board = Image.new('RGB', (2000, 1440), 'white')
    for x, image, label in [(0, web, f'{revision[:7]} PDF p{p}; physical P{n}'), (1000, im.convert('RGB'), f'Final print manga-{n:03}.png; page view')]:
        view = image.copy()
        view.thumbnail((990, 1400))
        board.paste(view, (x + (1000 - view.width)//2, 35))
        ImageDraw.Draw(board).text((x + 10, 10), label, fill='black')
    file = out / 'pages' / f'physical-{n:02}.png'
    board.save(file)
    manifest['pages'].append({'physical': n, 'pdfPage': p, 'print': str(src.relative_to(root)), 'sha256': sha(src), 'view': str(file.relative_to(root))})
for page in layout:
    nums = page['geom']['physical']
    ims = [Image.open(root / 'out/print' / f'manga-{n:03}.png') for n in nums]
    if len(ims) == 1:
        full = ims[0]
    else:
        bleed = round(3*600/25.4)
        full = Image.new('1', (2*(4441-bleed), 6213), 1)
        full.paste(ims[1].crop((0, 0, 4441-bleed, 6213)), (0, 0))
        full.paste(ims[0].crop((bleed, 0, 4441, 6213)), (4441-bleed, 0))
    sx, sy = full.width/(page['geom']['trimW']+6), full.height/(page['geom']['trimH']+6)
    for panel in page['panels']:
        b = panel['box']
        x, y = max(0, math.floor((b['x']+3)*sx)), max(0, math.floor((b['y']+3)*sy))
        w, h = min(full.width-x, math.floor(b['w']*sx)), min(full.height-y, math.floor(b['h']*sy))
        crop = full.crop((x, y, x+w, y+h))
        path = out / 'panels' / (panel['id']+'.png')
        crop.save(path, dpi=(600, 600))
        tiles = []
        for yy in range(0, h, 1500):
            for xx in range(0, w, 1500):
                file = out / 'tiles' / f"{panel['id']}-{yy//1500}-{xx//1500}.png"
                crop.crop((max(0, xx-40), max(0, yy-40), min(w, xx+1540), min(h, yy+1540))).save(file, dpi=(600,600))
                tiles.append(str(file.relative_to(root)))
        manifest['panels'].append({'id': panel['id'], 'physical': nums, 'pdfPage': page['geom']['index']+1, 'crop': str(path.relative_to(root)), 'box': [x,y,w,h], 'tiles': tiles})
assert len(manifest['panels']) == 69
(out / 'manifest.json').write_text(json.dumps(manifest, indent=2)+'\n')
print(f"Prepared 20 PDF/print page views, 69 native crops, {sum(len(p['tiles']) for p in manifest['panels'])} unscaled 600 dpi tiles; baseline SHA256 recorded.")
