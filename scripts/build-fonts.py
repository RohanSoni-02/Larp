"""Cut the static Bricolage Grotesque instances the app bundles in assets/fonts.

The text weights come from @expo-google-fonts/bricolage-grotesque (opsz 14).
Display titles and numerals need other points on the variable font's opsz and
wdth axes, which Google Fonts does not ship as static files.

    pip install fonttools
    python3 scripts/build-fonts.py
"""

import tempfile
import urllib.request
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

VF_URL = (
    "https://github.com/google/fonts/raw/main/ofl/bricolagegrotesque/"
    "BricolageGrotesque%5Bopsz%2Cwdth%2Cwght%5D.ttf"
)
OUT = Path(__file__).resolve().parent.parent / "assets" / "fonts"

# (family, style, axes)
CUTS = [
    ("Bricolage Grotesque Display", "ExtraBold", {"opsz": 96, "wdth": 100, "wght": 800}),
    ("Bricolage Grotesque Condensed", "SemiBold", {"opsz": 36, "wdth": 75, "wght": 600}),
    ("Bricolage Grotesque Condensed", "Bold", {"opsz": 36, "wdth": 75, "wght": 700}),
    ("Bricolage Grotesque Condensed", "ExtraBold", {"opsz": 36, "wdth": 75, "wght": 800}),
]


def rename(font: TTFont, family: str, style: str) -> str:
    ps = f"{family.replace(' ', '')}-{style}"
    name = font["name"]
    for rec in list(name.names):
        if rec.nameID in (1, 2, 3, 4, 6, 16, 17, 25):
            name.removeNames(nameID=rec.nameID)
    name.setName(family, 1, 3, 1, 0x409)
    name.setName("Regular", 2, 3, 1, 0x409)
    name.setName(f"{family} {style}", 4, 3, 1, 0x409)
    name.setName(ps, 6, 3, 1, 0x409)
    name.setName(f"1.001;ATLR;{ps}", 3, 3, 1, 0x409)
    name.setName(family, 16, 3, 1, 0x409)
    name.setName(style, 17, 3, 1, 0x409)
    return ps


def main() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        vf_path = Path(tmp) / "Bricolage-VF.ttf"
        urllib.request.urlretrieve(VF_URL, vf_path)
        for family, style, axes in CUTS:
            font = instancer.instantiateVariableFont(TTFont(vf_path), axes)
            if "STAT" in font:
                del font["STAT"]
            ps = rename(font, family, style)
            font.save(OUT / f"{ps}.ttf")
            print("wrote", OUT / f"{ps}.ttf")


if __name__ == "__main__":
    main()
