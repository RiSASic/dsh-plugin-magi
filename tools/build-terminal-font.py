#!/usr/bin/env python3
"""Build the redistributable MAGI terminal font subset.

The input is the user-provided Source Han Serif SC Heavy face from
SourceHanSerif-Heavy.ttc (SIL OFL 1.1).  Subsetting is a modification under
the OFL, so the output must not use the Reserved Font Name "Source".  This
script renames the subset to "MAGI Terminal Serif" and writes a WOFF2 file
used only by the terminal panel.

Usage:
  python3 tools/build-terminal-font.py \
    --source /path/to/SourceHanSerif-Heavy.ttc \
    --charset tools/terminal-font-charset.txt \
    --output assets/fonts/MAGI-Terminal-Serif-Heavy.subset.woff2
"""
import argparse
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont


def rename(font):
    family = "MAGI Terminal Serif"
    subfamily = "Heavy"
    full = f"{family} {subfamily}"
    postscript = "MAGITerminalSerif-Heavy"
    values = {
        1: family,
        2: "Regular",
        3: f"{family};{subfamily};1.000",
        4: full,
        5: "Version 1.000;MAGI-Terminal-Subset-1",
        6: postscript,
        16: family,
        17: subfamily,
    }
    for record in list(font["name"].names):
        if record.nameID == 7:
            continue
        if record.nameID == 10:
            value = "Subset of Source Han Serif SC Heavy for MAGI terminal display. Modified by subsetting and renaming under SIL OFL 1.1."
        elif record.nameID in values:
            value = values[record.nameID]
        else:
            continue
        record.string = value.encode(record.getEncoding())
    # Keep only the ASCII-safe PostScript name in the CFF/name table.
    if "CFF " in font:
        cff = font["CFF "].cff
        cff.fontNames = [postscript]
        top = cff.topDictIndex[0]
        top.FullName = full
        top.FamilyName = family
        top.Weight = subfamily


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", required=True)
    parser.add_argument("--charset", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--font-number", type=int, default=2, help="SC face is index 2 in the provided TTC")
    args = parser.parse_args()
    chars = Path(args.charset).read_text(encoding="utf-8")
    unicodes = sorted({ord(ch) for ch in chars if not ch.isspace() and ord(ch) <= 0x10FFFF})
    source = TTFont(args.source, fontNumber=args.font_number)
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["*"]
    options.hinting = False
    options.desubroutinize = True
    options.name_IDs = ["*"]
    options.name_languages = ["*"]
    options.notdef_outline = True
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(unicodes=unicodes)
    subsetter.subset(source)
    rename(source)
    source.flavor = "woff2"
    Path(args.output).parent.mkdir(parents=True, exist_ok=True)
    source.save(args.output)
    print(f"wrote {args.output} ({Path(args.output).stat().st_size} bytes, {len(unicodes)} requested codepoints)")


if __name__ == "__main__":
    main()
