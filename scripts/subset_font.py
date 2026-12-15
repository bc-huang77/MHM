"""Optional title/UI font build. Source: google/fonts/ofl/notoserifsc."""
from pathlib import Path
from shutil import copyfile
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.varLib.instancer import instantiateVariableFont

root = Path(__file__).resolve().parents[1]
source = root / 'artifacts/fonts'
dest = root / 'public/assets/fonts'
dest.mkdir(exist_ok=True, parents=True)
points = set(range(32, 127))
for path in [root / 'public/index.html', *(root / 'src').rglob('*.ts')]:
    points.update(map(ord, path.read_text(encoding='utf-8')))
font = TTFont(source / 'noto.ttf')
subsetter = subset.Subsetter()
subsetter.populate(unicodes=points)
subsetter.subset(font)
instantiateVariableFont(font, {'wght': 850}, inplace=True)
font.flavor = 'woff2'
font.save(dest / 'serif.woff2')
copyfile(source / 'OFL.txt', dest / 'OFL.txt')
print(len(points), 'codepoints requested')
