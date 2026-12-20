from collections import defaultdict
from html import unescape
from pathlib import Path
import re
import unicodedata

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables.otBase import USE_HARFBUZZ_REPACKER


TEXT_FILES = {".html", ".css", ".js", ".mjs", ".json", ".csv", ".svg", ".vtt", ".srt", ".ts", ".jsx", ".tsx"}
# FreeType 自动微调使用的汉字、替代字形所属脚本的基准字及竖排标点。
CJK_REFERENCES = set(map(ord, "田囗个为主些人他以们你來個們军到同和因地大它对對就已席想意愿我既时星是時景會有来民為照现現理生用當看着置者能自舰著裡要說说軍过还这进這進過道還那配里開雷露面顾齊―Ёё"))
CJK_REFERENCES.update(range(0x410, 0x450), range(0xFB00, 0xFB07), range(0xFE10, 0xFE1A), range(0xFE30, 0xFE50))
ESCAPE = re.compile(r"\\(?:u\{([0-9a-f]{1,6})\}|u([0-9a-f]{4})|x([0-9a-f]{2}))", re.I)
CSS_ESCAPE = re.compile(r"\\([0-9a-f]{1,6})", re.I)


def sources(root, entry):
    demos = root / "demos"
    directories = [demos / entry]
    if entry.startswith("cases/"):
        for page in (demos / "patterns").glob("*/index.html"):
            if entry + "/" in page.read_text(encoding="utf-8"):
                directories.append(page.parent)
    else:
        yield root / "site/runtime/material-shell.js"
    yield root / "kit/motion-kit.js"
    for directory in directories:
        for path in directory.rglob("*"):
            if not path.is_file() or path.suffix.lower() not in TEXT_FILES:
                continue
            if {"vendor", "source", "licenses", "LICENSES"}.isdisjoint(path.relative_to(directory).parts):
                yield path


def characters(root, entry):
    chars = set(map(chr, range(32, 127)))
    chars.update("\u00a0\u2009\u202f·×÷±−–—‘’“”…<>%‰°，。；：？！、（）《》「」〈〉【】　")
    for path in sources(root, entry):
        text = path.read_text(encoding="utf-8")
        if path.name == "motion-kit.js":
            text = re.sub(r"/\*.*?\*/|(?<!\S)//[^\n]*", "", text, flags=re.S)
        chars.update(text)
        if "&" in text:
            chars.update(unescape(text))
        if "\\" in text:
            for rx in ([ESCAPE, CSS_ESCAPE] if path.suffix in {".css", ".html"} else [ESCAPE]):
                for match in rx.finditer(text):
                    point = int(match[match.lastindex], 16)
                    if point <= 0x10FFFF:
                        chars.add(chr(point))
    text = "".join(sorted(chars))
    chars.update(text.upper() + text.lower() + unicodedata.normalize("NFD", text))
    return {ord(ch) for ch in chars if ord(ch) >= 32 and not 0xD800 <= ord(ch) <= 0xDFFF}


def make_subset(source, destination, points):
    opts = subset.Options()
    opts.layout_features = ["*"]
    opts.name_IDs = ["*"]
    opts.name_languages = ["*"]
    opts.name_legacy = True
    opts.notdef_outline = True
    opts.recommended_glyphs = True
    opts.glyph_names = True
    opts.legacy_kern = True
    opts.prune_unicode_ranges = False
    opts.prune_codepage_ranges = False
    with TTFont(source, recalcTimestamp=False, recalcBBoxes=False) as font:
        font.cfg[USE_HARFBUZZ_REPACKER] = True
        subsetter = subset.Subsetter(options=opts)
        if 0x4E00 in font.getBestCmap():
            points = points | CJK_REFERENCES
            if points.intersection(map(ord, "ªº")):
                points.update(range(0x2070, 0x208F), map(ord, "ªº¹²³ⁿᵒᴼ"))
            if points.intersection(range(0x391, 0x3CA)):
                points.update(range(0x391, 0x3CA))
        subsetter.populate(unicodes=points)
        subsetter.subset(font)
        font.save(destination)


def main():
    root = Path(__file__).resolve().parents[1]
    demos = root / "demos"
    entries = defaultdict(list)
    for dest in sorted(demos.glob("*/*/fonts/*")):
        demo = dest.parent.parent
        source = demo / "source" / "fonts" / dest.name
        if dest.suffix.lower() in {".ttf", ".woff2"} and source.is_file():
            entries[demo.relative_to(demos).as_posix()].append((source, dest))
    for entry, pairs in entries.items():
        chars = characters(root, entry)
        for source, dest in pairs:
            make_subset(source, dest, chars)
            print(f"{entry}/{dest.name} {source.stat().st_size} -> {dest.stat().st_size}")


if __name__ == "__main__":
    main()
