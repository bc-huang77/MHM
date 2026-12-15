"""Legacy v0.1 art pipeline. Run on exported PNGs, not needed to build or play."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / 'artifacts/art'
OUT = ROOT / 'artifacts/legacy'


def load(name):
    return Image.open(SRC / (name + '.png'))


def matte(pic):
    pic = pic.convert('RGBA')
    alpha = pic.getchannel('A').point(lambda a: 0 if a < 22 else 255 if a > 243 else a)
    pic.putalpha(alpha)
    return pic


def save(pic, name, size, q=91):
    path = OUT / (name + '.webp')
    path.parent.mkdir(exist_ok=True, parents=True)
    pic.thumbnail((size, size), Image.Resampling.LANCZOS)
    pic.save(path, quality=q, method=5)
    print(name, pic.size, path.stat().st_size)


def cut(src, names, cols, rows):
    pic = matte(load(src))
    w, h = pic.width / cols, pic.height / rows
    for i, name in enumerate(names.split()):
        x, y = i % cols, i // cols
        frame = pic.crop((round(x*w), round(y*h), round((x+1)*w), round((y+1)*h)))
        bounds = frame.getchannel('A').point(lambda a: 255 if a >= 110 else 0).getbbox()
        save(frame.crop(bounds), src + '/' + name, 360)


if __name__ == '__main__':
    save(load('cover').convert('RGB'), 'ui/title', 2048, 94)
    save(matte(load('logo')), 'ui/emblem', 1200, 95)
    save(matte(load('hunter')), 'hunter/poses', 1536, 94)
    cut('objects', 'amber flag sign bug ring ray mushroom thorn stone', 3, 3)
    cut('plants', 'fern flower rock ivy bloom bell fungus quartz violet crate lamp tent', 3, 4)
    # Four full-height panels. Only clear the background above the first tuft
    # of grass in each column. The cliff body must stay fully opaque.
    cliffs = load('cliffs').convert('RGBA')
    for name, bounds, channel in [
        ('moss', (3, 0, 1017, 980), 1), ('wood', (1030, 0, 2044, 1016), 0),
        ('crystal', (3, 983, 1017, 2046), 1), ('beam', (1030, 1027, 2044, 2046), None)
    ]:
        panel = cliffs.crop(bounds)
        if channel is not None:
            for x in range(panel.width):
                for y in range(63 if name == 'crystal' else 19):
                    rgb = panel.getpixel((x, y))
                    a = min(255, max(0, (rgb[channel] - 92) * 5))
                    if a == 255:
                        break
                    panel.putpixel((x, y), (*rgb[:3], a))
        save(panel, 'terrain/' + name, 1080, 92)
    for name in 'canopy roots nest falls mine hollow veil'.split():
        save(load(name).convert('RGB'), 'zones/' + name, 1536, 90)
