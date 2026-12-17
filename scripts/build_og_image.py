#!/usr/bin/env python3
"""G2 og image builder: 1200x630 og:image.

Full sign-in screenshot (portrait) centered at canvas height on the brand
navy background, app icon top-left. Text overlays avoided on purpose
(social scrapers render og text unreliably; the shot IS the message).
Run: python3 scripts/build_og_image.py
"""
from PIL import Image
import os
import sys

SRC = "public/landing/app-signin.png"
ICON = "public/icons/icon-transparent-512.png"
OUT = "public/landing/og-image.png"
W, H = 1200, 630
NAVY = (24, 42, 74)


def main() -> int:
    shot = Image.open(SRC).convert("RGB")
    scale = H / shot.height
    phone = shot.resize((int(shot.width * scale), H), Image.LANCZOS)
    canvas = Image.new("RGB", (W, H), NAVY)
    canvas.paste(phone, ((W - phone.width) // 2, 0))

    icon = Image.open(ICON).convert("RGBA").resize((110, 110), Image.LANCZOS)
    canvas.paste(icon, (48, (H - 110) // 2), icon)

    canvas.save(OUT, optimize=True)
    size = os.path.getsize(OUT)
    print(f"og image written: {OUT} ({size} bytes, {W}x{H})")
    if size > 300_000:
        print("og image too large for some scrapers (>300KB)")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
