import json
from pathlib import Path
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parent
out = root / "out/audit"
raw = (root / "out/audit-layout.json").read_text()
layout = json.loads(raw[raw.index("{"):])["layout"]
reading = []
for number in (10, 11):
    image = Image.open(root / f"out/editor-print/manga-{number:03}.png")
    assert image.mode == "1", (number, image.mode)
    assert image.size == (4441, 6213), (number, image.size)
    assert all(abs(d - 600) < 0.1 for d in image.info["dpi"])
    page = next(p for p in layout if p["id"] == f"p{number}")
    for panel in page["panels"]:
        b = panel["box"]
        scale = 600 / 25.4
        rect = (
            max(0, round((b["x"] + 1) * scale)),
            max(0, round((b["y"] + 1) * scale)),
            min(image.width, round((b["x"] + b["w"] + 5) * scale)),
            min(image.height, round((b["y"] + b["h"] + 5) * scale)),
        )
        image.crop(rect).save(out / f"pr92-{panel['id']}-600dpi.png", dpi=(600, 600))
    reading.append(image.convert("RGB").resize((700, 979)))
board = Image.new("RGB", (1400, 1004), "white")
draw = ImageDraw.Draw(board)
for index, image in enumerate(reading):
    draw.text((index * 700 + 10, 6), f"P{index + 10} PRINT 600 dpi / reading-size preview", fill="black")
    board.paste(image, (index * 700, 25))
board.save(out / "pr92-print-reading.png")
print("PASS: isolated P10/P11 print: two 4441x6213, 600-dpi, 1-bit pages; eight unresized native panel crops and a reading board saved.")
