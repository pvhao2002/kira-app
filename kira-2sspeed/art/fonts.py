"""Joins the Latin and Vietnamese (or Japanese) parts of web fonts into files Pillow can use. Usage: python fonts.py <folder with npm packages>"""
import sys
import tempfile
from pathlib import Path

from fontTools.merge import Merger
from fontTools.ttLib import TTFont

from tools import FONTS

FACES = {'be-vietnam-pro': (700, 900), 'bungee': (400,), 'lobster': (400,), 'anton': (400,), 'pacifico': (400,), 'oswald': (600,), 'playfair-display': (700,),
         'baloo-2': (700,), 'patrick-hand': (400,), 'barlow-condensed': (700,), 'dancing-script': (700,), 'dela-gothic-one': (400,), 'yuji-boku': (400,)}

if __name__ == '__main__':
    if len(sys.argv) == 1:
        print(*[f'@fontsource/{name}@5.3.1' for name in FACES])
        raise SystemExit
    source = Path(sys.argv[1])
    FONTS.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for name, weights in FACES.items():
            for w in weights:
                parts = []
                for sub in ('latin', 'latin-ext', 'vietnamese', 'japanese'):
                    p = source / name / 'files' / f'{name}-{sub}-{w}-normal.woff2'
                    if p.exists():
                        t = TTFont(p)
                        t.flavor = None
                        for k in ('GSUB', 'GPOS', 'GDEF', 'kern'):
                            if k in t:
                                del t[k]
                        t.save(f'{tmp}/{name}-{sub}.ttf')
                        parts.append(f'{tmp}/{name}-{sub}.ttf')
                Merger().merge(parts).save(FONTS / f'{name}-{w}.ttf')
