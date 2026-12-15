"""Optional art export. The renderer only loads the packaged WebP sprites."""
import argparse
import json
import numpy as np
from pathlib import Path

from PIL import Image, ImageDraw

from cold import ROOT, OUT, pixel, save

CACHE = ROOT / 'artifacts/combat'
(OUT/'beasts').mkdir(exist_ok=True)


def reference():
    """Color reference for the 3D mesh. Retain the native coordinate system of the three views."""
    for name in ['em059-orthographic','ems019-orthographic','ems019-detail','ems049-orthographic','ems049-detail']:
        src = Image.open(CACHE/'reference'/(name+'.png')).convert('RGB')
        assert src.width == 4800
        small = src.resize((1200,src.height//4),Image.Resampling.BOX)
        (CACHE/'reference'/(name+'.rgb')).write_bytes(small.tobytes())


def atlas(name):
    info = json.loads((CACHE/(name+'.json')).read_text())
    w, h = info['w'], info['h']
    img = Image.frombytes('RGBA', (info['width'], info['height']), (CACHE/(name+'.rgba')).read_bytes())
    # Indexed color grading keeps different poses on the same palette.
    graded = img.quantize(220, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).convert('RGBA')
    save(graded, 'beasts/'+name)
    review = Image.new('RGB', (w*4, h*len(info['clips'])), '#6897a6')
    d = ImageDraw.Draw(review)
    i = 0
    for row, (clip, n) in enumerate(info['clips'].items()):
        for j, f in enumerate((i,i+n//3,i+n*2//3,i+n-1)):
            cx, cy = f%info['columns']*w, f//info['columns']*h
            cell = graded.crop((cx,cy,cx+w,cy+h))
            x,y = j*w,row*h
            floor = y+round(info['y']*info['ratio'])
            d.line((x, floor, x+w, floor), '#476783')
            review.paste(cell,(x,y),cell)
            d.text((x+4,y+3),info['labels'][f], fill='white',size=14)
        i += n
    review.save(CACHE/(name+'-review.png'))


def background(name):
    save(pixel(Image.open(CACHE/(name+'.png')), (896,504), 256), 'zones/'+name)


def miasma():
    # Periodic flow at two spatial scales. The sprite edges dissipate before the core.
    w, h = 160, 88
    cells = Image.new('RGBA',(4*w, 4*h))
    v, u = np.mgrid[-1:1:h*1j,-1:1:w*1j]
    rng = np.random.default_rng(41)
    waves = []
    for j in range(14):
        rate = 1 if j < 7 else 2
        x,y = rng.normal(size=2) * (7 if j<7 else 21)
        waves.append((x*u+y*v+rng.uniform(0,6.28),rate if y>0 else -rate,0.16 if j<7 else 0.066))
    colors = np.array([[71,29,95],[89,35,117],[104,44,143],[126,57,163],[156,80,194],
                       [182,112,227],[208,144,241],[241,186,255]])
    for n in range(16):
        t = n*np.pi/8
        turbulence = sum(weight*np.sin(k+rate*t) for k,rate,weight in waves)
        wave = np.sin(8*u+v*5+t)*np.cos(v*8-2*t)
        dist = (np.abs(u)**2.65+(np.abs(v+0.07*np.cos(6*u+t)))**2.8)**0.38
        density = 1.33 - dist*1.5 + turbulence*0.43 + wave*0.09
        tint = (turbulence + 0.24*wave - v*0.56 + dist*1.16 + 0.24)*3
        rgb = colors[np.clip(tint,0,7).astype(int)]
        a = np.clip(np.minimum(density,(1-dist)*6),0,1)**0.62
        image = Image.fromarray(np.dstack((rgb,np.round(a*11)*20)).astype('uint8'))
        cells.paste(image,(n%4*w,n//4*h))
    save(cells,'beasts/miasma')


def hunter(folder):
    """Pack the original 06A B-07 drawings. Keep the study's frame numbers for editing."""
    meta = json.loads((folder/'sprites.json').read_text(encoding='utf-8'))
    sheet = meta['sheets']['Hunter-B07']
    assert sheet['frameSize'] == [192,152] and sheet['groundPivot'] == [80,132]
    layers = [Image.open(folder / name).convert('RGBA') for name in ('hunter.png', 'fx.png')]
    result = [Image.new('RGBA',(192*12,152*15)) for _ in layers]
    clips = 'chop side pair shield backhand hard reap guard guardcut counter skycut bash'
    for key in clips.split():
        for i in sheet['clips'][key]['seq']:
            x,y=i%16*192,i//16*152
            f = meta['frames'][i]
            # The study bakes a short jump into the sky cuts. Let live physics provide that height.
            dy = 131-f['box'][3] if key in ('skycut','bash') else 0
            for src,dst in zip(layers,result):
                part = src.crop((x,y,x+192,y+152-dy))
                dst.paste(part, (i%12*192, i//12*152+dy))
    for im,name in zip(result,('strikes','arcs')):
        save(im,'hunter/'+name)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('assets', nargs='*')
    parser.add_argument('--hunter', type=Path, help='Folder with 06A B-07 study sheets')
    args = parser.parse_args()
    if args.hunter:
        hunter(args.hunter)
    for asset in args.assets:
        if asset == 'miasma':
            miasma()
        elif asset == 'reference':
            reference()
        elif asset == 'portrait':
            src = Image.open(ROOT/'docs/images/hunter-06a.webp').crop((185, 16, 454, 285))
            save(pixel(src, (108,108), 160), 'hunter/portrait')
        elif asset in ['shower', 'cistern']:
            background(asset)
        else:
            atlas(asset)
