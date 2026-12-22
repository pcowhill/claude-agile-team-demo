"""Draws the logo + name candidates of #1377, each as one self-contained SVG with the text as outlines."""
import io, re, sys, pathlib
import uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen

FAVICON, FONTS, OUT = map(pathlib.Path, sys.argv[1:4])
OUT.mkdir(parents=True, exist_ok=True)
inner = re.sub(r'^\s*<svg[^>]*>|</svg>\s*$', '', FAVICON.read_text())

class Font:
    cache = {}
    def __new__(cls, name):
        if name not in cls.cache:
            fam = re.sub(r'-latin.*', '', name)
            tt = TTFont(FONTS / fam / 'files' / f'{name}.woff2'); tt.flavor = None
            buf = io.BytesIO(); tt.save(buf)
            self = object.__new__(cls); self.tt = tt; self.gs = tt.getGlyphSet(); self.upm = tt['head'].unitsPerEm
            self.hb = hb.Font(hb.Face(buf.getvalue())); self.cap = self.capheight()
            cls.cache[name] = self
        return cls.cache[name]
    def capheight(self):
        p = BoundsPen(self.gs); self.gs[self.tt.getBestCmap()[ord('E')]].draw(p); return p.bounds[3]

def text(font, s, size, x, mid=24.0, tracking=0.0, base=None):
    """The outline of `s` from x, its capitals centred on `mid`; returns (path, end x, baseline)."""
    f = Font(font); k = size / f.upm
    y = base if base is not None else mid + f.cap * k / 2
    buf = hb.Buffer(); buf.add_str(s); buf.guess_segment_properties(); hb.shape(f.hb, buf)
    order = f.tt.getGlyphOrder(); pen = SVGPathPen(f.gs, ntos=lambda v: f'{v:.2f}'.rstrip('0').rstrip('.'))
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        f.gs[order[info.codepoint]].draw(TransformPen(pen, (k, 0, 0, -k, x + pos.x_offset * k, y - pos.y_offset * k)))
        x += pos.x_advance * k + tracking
    return pen.getCommands(), x - tracking, y

def svg(name, body, width, defs=''):
    w = round(width + 1)
    out = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="48" viewBox="0 0 {w} 48" fill="none" role="img" aria-label="Browser Video Editor">'
           f'<title>Browser Video Editor</title>{f"<defs>{defs}</defs>" if defs else ""}'
           f'<svg x="0" y="1" width="48" height="46" viewBox="0 0 48 46">{inner}</svg>{body}</svg>\n')
    (OUT / f'{name}.svg').write_text(out); print(name, w, len(out))

p = lambda d, fill, extra='': f'<path d="{d}" fill="{fill}"{extra}/>'
X = 64
WHITE, SOFT, LILAC, BLUE, PURPLE = '#f5f3fa', '#bdb6cc', '#b78bff', '#47bfff', '#863bff'

d, e, _ = text('space-grotesk-latin-600-normal', 'Browser Video Editor', 37, X, tracking=-.3)
svg('1-clean', p(d, WHITE), e)

a, e, _ = text('outfit-latin-300-normal', 'Browser', 39, X)
b, e, _ = text('outfit-latin-700-normal', 'Video Editor', 39, e + 9)
svg('2-two-weights', p(a, SOFT) + p(b, WHITE), e)

d, e, _ = text('sora-latin-700-normal', 'Browser Video Editor', 34, X, tracking=-.6)
svg('3-logo-colours', p(d, 'url(#name)'), e,
    f'<linearGradient id="name" x1="{X}" x2="{e:.0f}" y1="0" y2="0" gradientUnits="userSpaceOnUse"><stop stop-color="#b07cff"/><stop offset=".55" stop-color="#8f8bff"/><stop offset="1" stop-color="{BLUE}"/></linearGradient>')

d, e, _ = text('michroma-latin-400-normal', 'BROWSER VIDEO EDITOR', 23.5, X, tracking=2.4)
svg('4-title-card', p(d, WHITE), e)

a, e, _ = text('manrope-latin-700-normal', 'Browser', 36, X, tracking=-.4)
x0 = e + 10; b, e, _ = text('manrope-latin-800-normal', 'Video', 34, x0 + 15, tracking=-.2)
x1 = e + 15; c, e, _ = text('manrope-latin-700-normal', 'Editor', 36, x1 + 11, tracking=-.4)
clip = (f'<rect x="{x0:.1f}" y="4" width="{x1-x0:.1f}" height="40" rx="7" fill="#6d28e0"/>'
        f'<rect x="{x0+4.5:.1f}" y="15" width="3" height="18" rx="1.5" fill="#d9c5ff"/><rect x="{x1-7.5:.1f}" y="15" width="3" height="18" rx="1.5" fill="#d9c5ff"/>')
svg('5-clip', p(a, WHITE) + clip + p(b, '#ffffff') + p(c, WHITE), e)

a, e, _ = text('exo-2-latin-800-italic', 'Browser', 40, X - 2, tracking=-.2)
b, e, _ = text('exo-2-latin-800-italic', 'Video', 40, e + 8, tracking=-.2)
c, e, _ = text('exo-2-latin-800-italic', 'Editor', 40, e + 8, tracking=-.2)
svg('6-fast', p(a, WHITE) + p(b, LILAC) + p(c, WHITE), e + 1)

d, e, _ = text('jetbrains-mono-latin-600-normal', 'Browser Video Editor', 29, X + 17, tracking=-1.2)
svg('7-address-bar', f'<rect x="{X-2}" y="3" width="{e-X+36:.1f}" height="42" rx="21" fill="#2b2735" stroke="#6b5c8c" stroke-width="2"/>'
    + p(d, WHITE) + f'<rect x="{e+6:.1f}" y="11.5" width="3.5" height="25" rx="1" fill="{BLUE}"/>', e + 36)

a, e1, _ = text('unbounded-latin-500-normal', 'BROWSER', 13.5, X, tracking=2.75, base=15.5)
b, e2, _ = text('unbounded-latin-700-normal', 'Video Editor', 24.5, X, tracking=-.3, base=41.5)
svg('8-two-lines', p(a, LILAC) + p(b, WHITE), max(e1, e2))
