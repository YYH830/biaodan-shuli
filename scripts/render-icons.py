#!/usr/bin/env python3
"""从 logo-master 生成工具栏图标：把蓝紫底改成薄荷绿，并铺满画布。"""

from __future__ import annotations

import colorsys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ICONS = ROOT / "icons"
CANDIDATES = [
    ROOT.parent / "biaodan-shuli-assets" / "logo-master.png",
    ICONS / "_master-source.png",
]

# 主题色：#0f766e，阴影偏向 #0b3b36。源文件底色约为 #4038d0。
TEAL_H = 176.0 / 360.0
SRC_V = 208 / 255  # 典型蓝底明度
TARGET_V = 0.52


def recolor_background(im: Image.Image) -> Image.Image:
    im = im.convert("RGBA")
    pixels = im.load()
    width, height = im.size
    for y in range(height):
        for x in range(width):
            r, g, b, a = pixels[x, y]
            if a == 0:
                continue
            h, s, v = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
            hue = h * 360.0
            # 只改蓝紫底，不动白色表单、彩条和已有绿勾。
            if 205 <= hue <= 285 and s >= 0.28 and v >= 0.15 and b >= r and b > g + 20:
                v_new = max(0.16, min(0.72, v * (TARGET_V / SRC_V)))
                s_new = min(1.0, max(0.55, s * 1.12))
                nr, ng, nb = colorsys.hsv_to_rgb(TEAL_H, s_new, v_new)
                pixels[x, y] = (int(nr * 255 + 0.5), int(ng * 255 + 0.5), int(nb * 255 + 0.5), a)
    return im


def content_square(im: Image.Image) -> Image.Image:
    im = im.convert("RGBA")
    bbox = im.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox()
    if not bbox:
        return im
    x0, y0, x1, y1 = bbox
    cx = (x0 + x1) / 2
    cy = (y0 + y1) / 2
    side = max(x1 - x0, y1 - y0)
    sx0 = max(0, int(round(cx - side / 2)))
    sy0 = max(0, int(round(cy - side / 2)))
    sx1 = min(im.width, sx0 + side)
    sy1 = min(im.height, sy0 + side)
    return im.crop((sx0, sy0, sx1, sy1))


def main() -> None:
    src = next((path for path in CANDIDATES if path.exists()), None)
    if src is None:
        raise SystemExit("missing logo master")
    # 已是绿色母版时不要再染色（_master-source 可能已被转换）。
    image = Image.open(src)
    if src.name != "_master-source.png" or "logo-master" in str(src):
        image = recolor_background(image)
    cropped = content_square(image)
    ICONS.mkdir(parents=True, exist_ok=True)
    cropped.save(ICONS / "_master-source.png", optimize=True)
    for size in (16, 32, 48, 128):
        icon = cropped.resize((size, size), Image.Resampling.LANCZOS)
        icon.save(ICONS / f"icon{size}.png", optimize=True)
        icon.save(ICONS / f"icon{size}_darktheme.png", optimize=True)
        print("wrote", size)


if __name__ == "__main__":
    main()
