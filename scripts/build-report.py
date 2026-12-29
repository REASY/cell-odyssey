#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# dependencies = ["Markdown==3.10.2"]
# ///
"""Build the InnerCosmos discovery report from the repository Markdown and SVG."""

import json
import os
from pathlib import Path
import re
import shutil
import subprocess
from tempfile import TemporaryDirectory

try:
    from markdown import markdown
except ImportError:
    raise SystemExit("Install Python-Markdown or run 'uv run scripts/build-report.py'.")

SCRIPTS = Path(__file__).resolve().parent
ROOT = SCRIPTS.parent
SCIENCE = ROOT / "docs/science"
OUTPUT = SCIENCE / "InnerCosmos-scientific-discovery.pdf"
KATEX_CSS = SCRIPTS / "node_modules/katex/dist/katex.min.css"

# Start these sections on fresh pages in the print edition.
PAGE_BREAKS = (
    "Strain is part", "What is inside", "2.4 Other", "5.4 Membranes",
    "5.5 Space", "5.6 Synchronizing", "7.3 Mapping", "7.5 Exchange",
    "Questions that determine",
)


def report_html(chapters: dict[str, Path]) -> str:
    formulas = []

    def protect_math(match):
        # Keep Markdown from interpreting underscores, stars or pipes inside TeX.
        tex = match.group()
        formulas.append([tex.strip("$").strip(), tex.startswith("$$")])
        return f"MATHOBJ{len(formulas)}END"

    def local_link(match):
        source, anchor = match.groups()
        number = source[:2]
        if number not in chapters or chapters[number].name != source:
            raise ValueError(f"Unknown report chapter {source}")
        return f'href="#{anchor or "part" + number}"'

    sections = []
    for number, path in {"00": SCIENCE / "README.md", **chapters}.items():
        source = path.read_text(encoding="utf-8")
        source = re.sub(r"<!-- repo-only -->.*?<!-- /repo-only -->", "", source, flags=re.S)
        source = re.sub(r"\$\$[\s\S]*?\$\$|\$[^$\n]+?\$", protect_math, source)
        html = markdown(source, extensions=["tables", "sane_lists"])
        html = re.sub(r'href="(\d\d-[^"#]+\.md)(?:#([^"]+))?"',
                      local_link, html)
        html = re.sub(r'src="([^"]+)"',
                      lambda m: f'src="{(path.parent / m[1]).resolve(strict=True).as_uri()}"', html)
        html = re.sub(r"<h1>(\d+) · (.*?)</h1>", r"<h1><b>\1</b>\2</h1>", html)
        # Attach each atlas anchor to its heading so it follows the page break.
        html = re.sub(r'(?:<p>)?<a id="(a\d+)"></a>(?:</p>)?\s*<h2>', r'<h2 id="\1">', html)
        for heading in PAGE_BREAKS:
            html = html.replace(f"<h2>{heading}", f'<h2 class="new">{heading}')
            html = html.replace(f"<h3>{heading}", f'<h3 class="new">{heading}')

        if number == "00":
            html = html.replace(
                "<h1>InnerCosmos · Scientific discovery report</h1>",
                '<div class="kicker">SCIENTIFIC DISCOVERY REPORT &nbsp; / &nbsp; 01</div>'
                "<h1>InnerCosmos</h1>",
            )
            html = html.replace("<h2>Report</h2>", '<h2 class="new">Contents</h2>')
            links = re.findall(r'href="#part(\d+)"', html)
            if links != list(chapters):
                raise ValueError("The science README contents must list every numbered chapter in order.")
            html = html.replace("</th>\n</tr>", "</th><th>Page</th>\n</tr>", 1)
            rows = iter(links)
            html = re.sub(r"</td>\s*</tr>", lambda _: f"</td><td>PAGE{next(rows)}</td></tr>", html)
        sections.append(f'<section class="p{number}" id="part{number}">{html}</section>')

    # Render formulas once, even if pagination takes multiple Chrome passes.
    result = subprocess.run(
        ["node", SCRIPTS / "render-math.cjs"], input=json.dumps(formulas),
        text=True, stdout=subprocess.PIPE, check=True,
    )
    equations = json.loads(result.stdout)
    body = re.sub(r"MATHOBJ(\d+)END", lambda m: equations[int(m[1]) - 1], "\n".join(sections))
    css = (SCRIPTS / "vita-print.css").read_text(encoding="utf-8")
    return (
        '<!doctype html><html lang="en"><head><meta charset="UTF-8">'
        '<title>InnerCosmos · Scientific discovery report</title>'
        f'<link rel="stylesheet" href="{KATEX_CSS.as_uri()}">'
        f"<style>{css}</style></head><body>{body}</body></html>"
    )


def build(chrome: str, work: Path) -> None:
    sources = sorted(SCIENCE.glob("[0-9][0-9]-*.md"))
    chapters = {p.name[:2]: p for p in sources}
    if len(chapters) != len(sources) or "00" in chapters:
        raise ValueError("Use a unique chapter number from 01 to 99 for each file.")
    template = report_html(chapters)
    html = work / "report.html"
    pdf = work / "report.pdf"
    pages = {}
    for _ in range(4):
        html.write_text(
            re.sub(r"PAGE(\d\d)", lambda m: pages.get(m[1], "00"), template),
            encoding="utf-8",
        )
        pdf.unlink(missing_ok=True)
        subprocess.run([
            chrome, "--headless", "--disable-gpu", "--no-first-run",
            "--no-default-browser-check", "--disable-background-networking",
            f"--user-data-dir={work / 'profile'}", "--no-pdf-header-footer",
            f"--print-to-pdf={pdf}", html.as_uri(),
        ], check=True, timeout=120)
        # Chrome emits named destinations for links in the contents table.
        destinations = subprocess.check_output(["pdfinfo", "-dests", pdf], text=True)
        actual = {number: page for page, number in re.findall(
            r'^\s*(\d+)\s+\[.*?\]\s+"part(\d\d)"', destinations, re.M
        )}
        if actual.keys() != chapters.keys() or not actual:
            raise ValueError("Missing chapter destinations in the PDF. Check the contents links.")
        if pages == actual:
            pdf.replace(OUTPUT)
            print(f"Built {OUTPUT.relative_to(ROOT)} from {len(chapters)} chapters.")
            return
        pages = actual
    raise RuntimeError("Contents page numbers did not stabilize. Previous PDF preserved.")


def main() -> None:
    if not KATEX_CSS.is_file():
        raise SystemExit("Run 'npm ci --prefix scripts' to install KaTeX.")
    for tool in ("node", "pdfinfo"):
        if not shutil.which(tool):
            raise SystemExit(f"Missing {tool}. See scripts/README.md.")
    browsers = ("google-chrome", "chromium", "chromium-browser", "chrome")
    chrome = os.environ.get("CHROME") or next((b for b in browsers if shutil.which(b)), None)
    if not chrome or not shutil.which(chrome):
        raise SystemExit("Install Chrome or Chromium, or set CHROME to its executable path.")
    # Use the destination filesystem for an atomic replacement after validation.
    with TemporaryDirectory(dir=OUTPUT.parent) as work:
        build(chrome, Path(work))


if __name__ == "__main__":
    main()
