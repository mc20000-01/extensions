#!/usr/bin/env python3
"""Render SVG icons to ASCII art for visual checking.

Usage:
  python3 tools/render_icons.py                 # all */icon.svg
  python3 tools/render_icons.py AsmBlocks/icon.svg
  python3 tools/render_icons.py --size 100 path/to/icon.svg
"""
import argparse
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

ASCII = " .:-=+*#%@"

def render_svg_to_png(svg_path, png_path, size):
    subprocess.run(
        ["rsvg-convert", "-w", str(size), "-h", str(size), "-o", str(png_path), str(svg_path)],
        check=True,
    )

def image_to_ascii(png_path, size):
    img = Image.open(png_path).convert("L").resize((size, size))
    pixels = list(img.getdata())
    lines = []
    for y in range(size):
        row = pixels[y * size:(y + 1) * size]
        lines.append("".join(ASCII[min(len(ASCII) - 1, p * len(ASCII) // 256)] for p in row))
    return "\n".join(lines)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("paths", nargs="*", help="SVG files (default: */icon.svg)")
    parser.add_argument("--size", type=int, default=100, help="ASCII width/height (default 100)")
    args = parser.parse_args()

    if not args.paths:
        args.paths = sorted(str(p) for p in Path(".").glob("*/icon.svg"))

    for svg in args.paths:
        svg_path = Path(svg)
        if not svg_path.exists():
            print(f"missing: {svg}", file=sys.stderr)
            continue
        with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as f:
            png_path = f.name
        try:
            render_svg_to_png(svg_path, png_path, args.size)
            art = image_to_ascii(png_path, args.size)
        finally:
            try:
                os.unlink(png_path)
            except OSError:
                pass
        print(f"===== {svg} =====")
        print(art)
        print()

if __name__ == "__main__":
    main()
