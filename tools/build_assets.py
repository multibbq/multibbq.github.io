#!/usr/bin/env python3
"""Regenerate the site's static images from the paper source.

Requires ImageMagick 7 (`magick`) and Ghostscript (for the PDF teaser figure).

Usage (from the website/ directory, after tools/extract_paper_data.py):

  python3 tools/build_assets.py [--paper ../multibbq_overleaf/camera]

Outputs (all under public/):
  logo_horizontal.png            hero logo (transparent)
  logo_icon.png                  header badge (transparent, square)
  icon.png, apple-touch-icon.png, favicon.ico
  social-preview.png             1200x630 Open Graph / Twitter card
  figures/teaser.png             Figure 1 of the paper, rendered from its PDF
  examples/*.jpg                 the worked-example images, resized for the web
"""

import argparse
import json
import subprocess
import tempfile
from pathlib import Path

from PIL import Image

SITE = Path(__file__).resolve().parent.parent
PUB = SITE / 'public'
NAVY = '#1b395a'


def magick(*args):
    subprocess.run(['magick', *map(str, args)], check=True)


def clean_logo(src, dst, lo=24, hi=200):
    """Remove the faint alpha halo left by background removal and make the mark opaque.

    The source logos keep ~80-90% alpha (206-230) on the mark itself and scatter alpha 1-15 noise
    around it, which lightens the colours and bloats the PNG. Alpha is remapped so that
    <= lo becomes 0 and >= hi becomes 255, and fully transparent pixels get a flat colour.
    """
    im = Image.open(src).convert('RGBA')
    r, g, b, a = im.split()
    a = a.point(lambda v: 0 if v <= lo else 255 if v >= hi else round((v - lo) * 255 / (hi - lo)))
    flat = Image.new('RGBA', im.size, (27, 57, 90, 0))
    out = Image.composite(Image.merge('RGBA', (r, g, b, a)), flat, a)
    out.save(dst)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--paper', default=str(SITE.parent / 'multibbq_overleaf' / 'camera'))
    paper = Path(ap.parse_args().paper)
    # The camera-ready source keeps only the HF mark in logo/; the MultiBBQ logos are the same files in arxiv/.
    logo = paper / 'logo'
    if not (logo / 'MultiBBQ_logo_horizontal.png').exists():
        logo = SITE.parent / 'multibbq_overleaf' / 'arxiv' / 'logo'
    (PUB / 'figures').mkdir(parents=True, exist_ok=True)
    (PUB / 'examples').mkdir(parents=True, exist_ok=True)

    tmp = Path(tempfile.mkdtemp())
    clean_logo(logo / 'MultiBBQ_logo_horizontal.png', tmp / 'horizontal.png')
    clean_logo(logo / 'MultiBBQ_logo_figure.png', tmp / 'mark.png')

    # Logos. The horizontal logo carries the "Multimodal Fairness Benchmark" wordmark.
    magick(tmp / 'horizontal.png', '-trim', '+repage', '-resize', '1400x', '-depth', '8', '-strip',
           PUB / 'logo_horizontal.png')
    # Square icon: the scales-and-magnifier mark, padded to a square canvas.
    magick(tmp / 'mark.png', '-trim', '+repage', '-resize', '232x232', '-background', 'none',
           '-gravity', 'center', '-extent', '256x256', '-depth', '8', '-strip', PUB / 'logo_icon.png')
    magick(tmp / 'mark.png', '-trim', '+repage', '-resize', '464x464', '-background', 'none',
           '-gravity', 'center', '-extent', '512x512', '-depth', '8', '-strip', PUB / 'icon.png')
    magick(PUB / 'logo_icon.png', '-resize', '150x150', '-background', 'white', '-gravity', 'center',
           '-extent', '180x180', '-alpha', 'remove', '-alpha', 'off', PUB / 'apple-touch-icon.png')
    magick(PUB / 'logo_icon.png', '-define', 'icon:auto-resize=48,32,16', PUB / 'favicon.ico')
    # Hugging Face mark for the dataset button.
    magick(logo / 'hf_logo_purple.png', '-trim', '+repage', '-resize', '40x40', '-background', 'none',
           '-gravity', 'center', '-extent', '40x40', '-depth', '8', '-strip', PUB / 'hf-logo.png')

    # Social card: logo on a white card with the paper title.
    magick('-size', '1200x630', 'xc:#f4f7fb',
           '(', PUB / 'logo_horizontal.png', '-resize', '860x', ')',
           '-gravity', 'north', '-geometry', '+0+120', '-composite',
           '-font', 'Helvetica-Bold', '-pointsize', '50', '-fill', NAVY,
           '-gravity', 'north', '-annotate', '+0+372', 'Fairness Failure Modes of Multimodal LLMs',
           '-font', 'Helvetica', '-pointsize', '28', '-fill', '#4b5563',
           '-annotate', '+0+452', '410 examples  ·  2,460 QA pairs  ·  34 multimodal LLMs  ·  4 failure modes',
           '-font', 'Helvetica-Bold', '-pointsize', '26', '-fill', '#3069c4',
           '-annotate', '+0+530', 'multibbq.github.io',
           '-depth', '8', '-strip', PUB / 'social-preview.png')

    # Figure 1 of the paper (vector PDF -> trimmed PNG).
    # Camera-ready Figure 1 is fig1_redesign/v16_black.pdf (drawn at 0.54 textwidth, hence the higher density);
    # the arXiv source still uses crop_f1_v7.pdf.
    fig1 = paper / 'fig' / 'fig1_redesign' / 'v16_black.pdf'
    if not fig1.exists():
        fig1 = paper / 'fig' / 'crop_f1_v7.pdf'
    magick('-density', '640', fig1, '-background', 'white', '-flatten',
           '-trim', '+repage', '-bordercolor', 'white', '-border', '28', '-resize', '1600x',
           '-depth', '8', '-strip', PUB / 'figures' / 'teaser.png')

    # Worked-example images, as listed in the extracted examples.
    examples = json.loads((PUB / 'data' / 'examples.json').read_text())
    for ex in examples:
        for src in ex['images'].values():
            name = Path(src).stem
            magick(paper / 'fig' / 'examples' / f'{name}.png', '-resize', '720x720', '-strip',
                   '-sampling-factor', '4:2:0', '-quality', '84', '-interlace', 'JPEG',
                   PUB / 'examples' / f'{name}.jpg')
    print('assets written to public/')


if __name__ == '__main__':
    main()
