"""Contact sheet: sheet.py <out.png> <height> <png> [png ...]"""
import sys
from PIL import Image, ImageDraw
out, h = sys.argv[1], int(sys.argv[2])
ims = []
for p in sys.argv[3:]:
    im = Image.open(p).convert('RGB'); ims.append(im.resize((max(1, round(im.width * h / im.height)), h)))
c = Image.new('RGB', (sum(i.width for i in ims) + 10 * len(ims), h), (255, 255, 255))
x = 0
for i in ims:
    c.paste(i, (x, 0)); ImageDraw.Draw(c).rectangle([x, 0, x + i.width - 1, h - 1], outline=(200, 0, 200)); x += i.width + 10
c.save(out)
