from pathlib import Path
import json
from PIL import Image

root = Path(__file__).resolve().parent
files = sorted((root / "out/web").glob("manga-*.png"))
assert len(files) == 19
assert files[13].name == "manga-014-015.png"
images = [Image.open(path).convert("RGB") for path in files]
assert images[13].width > images[13].height
images[0].save(root / "out/hamidashi.pdf", save_all=True,
               append_images=images[1:], resolution=150.0, quality=95,
               title="ハミダシ", author="ハミダシ制作室")
(root / "out/hamidashi-pdf-pages.json").write_text(
    json.dumps([p.name for p in files], indent=2) + "\n")
data = (root / "out/hamidashi.pdf").read_bytes()
assert b"/Count 19" in data
print("PASS: out/hamidashi.pdf: 19 pages in numerical story order; P14–15 retained as the 14th, landscape PDF page.")
