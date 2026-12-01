from pathlib import Path
import json
from PIL import Image

root = Path(__file__).resolve().parent
out = root / 'out/editor-a722b86'
manifest = json.loads((out / 'manifest.json').read_text())
paths = []
for n in (10, 11):
    page = Image.open(root / f'out/print/manga-{n:03}.png')
    boxes = [p['box'] for p in manifest['panels'] if p['physical'] == [n]]
    for i, (x, y, w, h) in enumerate(boxes):
        for side, box in [('top', (x-80,y-100,x+w+80,y+80)), ('bottom',(x-80,y+h-80,x+w+80,y+h+100)), ('left',(x-100,y-80,x+80,y+h+80)), ('right',(x+w-80,y-80,x+w+100,y+h+80))]:
            box = (max(0,box[0]),max(0,box[1]),min(page.width,box[2]),min(page.height,box[3]))
            strip = page.crop(box)
            if strip.width > strip.height:
                for start in range(0,strip.width,1400):
                    path = out / 'tiles' / f'gutter-p{n}-{i+1}-{side}-{start}.png'
                    strip.crop((start,0,min(start+1500,strip.width),strip.height)).save(path)
                    paths.append(str(path))
            else:
                for start in range(0,strip.height,1400):
                    path = out / 'tiles' / f'gutter-p{n}-{i+1}-{side}-{start}.png'
                    strip.crop((0,start,strip.width,min(start+1500,strip.height))).save(path)
                    paths.append(str(path))
(out / 'gutter-paths.json').write_text(json.dumps(paths,indent=2)+'\n')
print(f'Prepared {len(paths)} unscaled native gutter strips.')
