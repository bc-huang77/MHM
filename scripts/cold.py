"""Optional artwork pipeline. Expects the local source plates under artifacts/."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / 'artifacts/cold'
HABITAT = ROOT / 'artifacts/habitat'
OUT = ROOT / 'public/assets'
LEGACY = ROOT / 'artifacts/legacy'


def pixel(pic, size, colors=192):
    pic = pic.convert('RGBA').resize(size, Image.Resampling.LANCZOS)
    alpha = pic.getchannel('A').point(lambda v: 255 if v >= 115 else 0)
    rgb = pic.convert('RGB').filter(ImageFilter.UnsharpMask(1, 88, 5))
    rgb = rgb.quantize(colors, dither=Image.Dither.NONE).convert('RGB')
    rgb.putalpha(alpha)
    return rgb


def save(pic, name):
    pic.save(OUT / (name + '.webp'), lossless=True, method=5)


def scenery():
    for name in 'canopy roots nest falls ravine hollow veil molt title'.split():
        src = HABITAT / (name + '.png')
        title = name == 'title'
        pic = Image.open(src).convert('RGB')
        pic = pixel(pic, (960, 540) if title else (768, 432), 256)
        save(pic, ('ui/' if title else 'zones/') + name)

    shale = pixel(Image.open(HABITAT / 'shale.png'), (512, 512), 96)
    save(shale.resize((1024, 1024), Image.Resampling.NEAREST), 'terrain/shale')

    for name in ('terrain/moss', 'terrain/wood'):
        pic = Image.open(LEGACY / (name + '.webp')).convert('RGBA')
        arr = np.array(pic, dtype=float)
        r, g, b = arr[:, :, :3].copy().transpose(2, 0, 1)
        arr[:, :, 0] = .42*r + .12*b
        arr[:, :, 1] = .55*g + .15*b + .08*r
        arr[:, :, 2] = .51*b + .15*r + .16*g + 9
        graded = pixel(Image.fromarray(arr.astype('uint8')), tuple(round(.44*n) for n in pic.size), 96)
        save(graded.resize(pic.size, Image.Resampling.NEAREST), name)


def tendril():
    # A golden curled shoot, with its opening centred on the silk anchor.
    pic = Image.new('RGBA', (54, 54))
    d = ImageDraw.Draw(pic)
    for width, color in [(11, '#132319'), (8, '#754117'), (6, '#d59321'), (3, '#ffe976')]:
        d.arc((4, 4, 50, 50), -97, 265, color, width)
    d.arc((7, 7, 47, 47), 140, 250, '#fffebe', 2)
    d.arc((7, 7, 47, 47), -30, 100, '#fffebe', 2)
    d.arc((15, 6, 33, 21), -110, 118, '#422b0b', 7)
    d.arc((15, 6, 33, 21), -110, 118, '#ffe361', 4)
    for x,y,side in [(29,10,1),(24,8,-1),(32,44,1),(18,41,-1)]:
        d.polygon([(x,y),(x+6*side,y-6),(x+19*side,y-6),(x+10*side,y+3),(x+5*side,y+3)],'#102918')
        d.polygon([(x,y),(x+7*side,y-5),(x+17*side,y-5),(x+9*side,y+1)],'#729322')
        d.line([(x,y),(x+7*side,y-4),(x+17*side,y-5)],'#f9f88b',2)
    save(pic, 'objects/ring')


def cut(name, folder, names, widths):
    pic = Image.open(SRC / (name + '.png')).convert('RGBA')
    w, h = pic.width//3, pic.height//3
    for i, (label, width) in enumerate(zip(names.split(), widths)):
        x, y = i%3*w, i//3*h
        if label=='ray':
            x -= 48
        sprite = pic.crop((x, y, x+w+(48 if label=='ray' else 0), y+h))
        if label == '-':
            continue
        box = sprite.getchannel('A').point(lambda a: 255 if a>113 else 0).getbbox()
        sprite = sprite.crop(box)
        result = pixel(sprite,(width,round(width*sprite.height/sprite.width)),96)
        print(label,result.size)
        save(result,folder+'/'+label)


def props():
    cut('relics','objects','amber flag - bug - ray thorn', [34,72,46,84,54,96,96])
    cut('foliage','plants','fern flower rock ivy bloom bell fungus', [76]*7)
    tendril()


if __name__ == '__main__':
    scenery()
    props()
