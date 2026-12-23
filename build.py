#!/usr/bin/env python3
"""Bundle the single-file Christmas gift page.

Everything (CSS, Three.js, Web Audio music, scene logic) is inlined into
index.html so the experience can be shared as one file, without a server
or any network requests.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
VENDOR = ROOT / "vendor"
OUTPUT = ROOT / "index.html"


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def safe_inline(code: str) -> str:
    # Never let inlined script/code close its own <script> tag.
    return code.replace("</script", "<\\/script")


def main() -> int:
    shell = read(SRC / "shell.html")
    css = read(SRC / "style.css")
    audio = read(SRC / "audio.js")
    skyfx = read(SRC / "skyfx.js")
    app = read(SRC / "app.js")
    three = read(VENDOR / "three.min.js")

    # Three r160 still ships the classic UMD build, but starts with a
    # deprecation console.warn and a comma. Replace it with `void 0,` so the
    # following function expression stays syntactically valid and the console
    # stays clean.
    three = re.sub(
        r"^console\.warn\([^\n]*\),\r?\n",
        "void 0,\n",
        three,
        count=1,
    )

    for token, name in (("/*__CSS__*/", css), ("/*__THREE__*/", three), ("/*__JS__*/", audio + "\n" + skyfx + "\n" + app)):
        if token not in shell:
            print(f"missing placeholder: {token}", file=sys.stderr)
            return 1

    html = shell.replace("/*__CSS__*/", css, 1)
    html = html.replace("/*__THREE__*/", safe_inline(three), 1)
    html = html.replace("/*__JS__*/", safe_inline(audio + "\n" + skyfx + "\n" + app), 1)
    OUTPUT.write_text(html, encoding="utf-8")

    size_kb = OUTPUT.stat().st_size / 1024
    print(f"built {OUTPUT} ({size_kb:.1f} KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
