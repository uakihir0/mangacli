from pathlib import Path
import hashlib
import json

from PIL import Image, ImageChops
from pypdf import PdfReader

root = Path(__file__).resolve().parent
status = json.loads((root / "out/lettering-review/step5-print-status.json").read_text())
assert status["status"] == "completed", "Wait for the fresh default print render"
files = sorted((root / "out/print").glob("manga-*.png"))
assert [p.name for p in files] == [f"manga-{i:03}.png" for i in range(1, 21)]
images = [Image.open(path) for path in files]
for path, image in zip(files, images):
    assert image.mode == "1" and path.read_bytes()[24] == 1, path
    assert image.size == (4441, 6213), (path, image.size)
    assert all(abs(dpi - 600) < 0.01 for dpi in image.info["dpi"]), path

output = root / "out/hamidashi-print.pdf"
images[0].save(output, save_all=True, append_images=images[1:], resolution=600.0,
               title="ハミダシ", author="ハミダシ制作室")

reader = PdfReader(output)
assert len(reader.pages) == 20
pages = []
for number, (page, source, path) in enumerate(zip(reader.pages, images, files), 1):
    width, height = source.size
    points = [float(page.mediabox.width), float(page.mediabox.height)]
    assert all(abs(actual - pixels * 72 / 600) < 0.001
               for actual, pixels in zip(points, source.size))
    assert all(abs(actual * 25.4 / 72 - expected) < 0.02
               for actual, expected in zip(points, (188, 263)))
    objects = page["/Resources"]["/XObject"]
    assert len(objects) == 1
    embedded = next(iter(objects.values())).get_object()
    assert embedded["/BitsPerComponent"] == 1
    assert embedded["/ColorSpace"] == "/DeviceGray"
    assert embedded["/Width"] == width and embedded["/Height"] == height
    assert embedded["/Filter"] == ["/CCITTFaxDecode"]
    assert embedded["/DecodeParms"][0]["/K"] == -1
    extracted = page.images[0].image
    assert extracted.mode == "1"
    assert ImageChops.difference(source, extracted).getbbox() is None, path
    pages.append({"page": number, "source": path.name, "pixels": list(source.size),
                  "millimetres": [round(value * 25.4 / 72, 6) for value in points],
                  "dpi": [round(pixels * 72 / value, 6)
                          for pixels, value in zip(source.size, points)],
                  "bits": 1, "compression": "CCITT Group 4",
                  "pixelIdentical": True,
                  "sourceSha256": hashlib.sha256(path.read_bytes()).hexdigest()})

report = {"pdf": str(output.relative_to(root)), "pages": pages,
          "bytes": output.stat().st_size,
          "sha256": hashlib.sha256(output.read_bytes()).hexdigest()}
(root / "out/lettering-review/print-pdf-check.json").write_text(
    json.dumps(report, indent=2) + "\n")
print("PASS: out/hamidashi-print.pdf: 20 physical pages in manga-001..020 order; "
      "all embedded images pixel-identical to their corresponding print PNGs.")
print("PASS: every PDF page: 1-bit DeviceGray, CCITT Group 4, 600 x 600 dpi; "
      "MediaBox matches rendered B5 + 3 mm bleed on each edge.")
for pixels, mm in sorted({(tuple(p["pixels"]), tuple(p["millimetres"])) for p in pages}):
    print(f"Page geometry: {pixels[0]} x {pixels[1]} px; {mm[0]} x {mm[1]} mm.")
print(f"PDF size: {report['bytes']:,} bytes ({report['bytes'] / 1024**2:.2f} MiB).")
for source in images:
    source.close()
