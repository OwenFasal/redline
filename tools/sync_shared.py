#!/usr/bin/env python3
"""Copy the shared nav, footer and head script from index.html into every subpage.

site-home owns the blocks (index.html). This copies them, byte for byte, into
features/, download/, changelog/, docs/, privacy/ and 404.html, changing only
the relative prefix ("./" -> "../" in the folder pages) and putting
aria-current="page" on the current page's links in the nav and the menu.
In 404.html the images are lazy: GitHub Pages shows that page at any missing
address, and the browser's look-ahead would fetch an eager image from the
missing address's folder before the page's script sets the base (a failed
request and a console error on deeper addresses).

    python3 -I tools/sync_shared.py            # rewrite the subpages
    python3 -I tools/sync_shared.py --check    # exit 1 if any subpage differs

tools/check_site.py checks the same identity.
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
PAGES = {  # file: (prefix, the hrefs of this page's own links, before the prefix)
    "features/index.html": ("../", ["features/"]),
    "download/index.html": ("../", ["download/"]),
    "changelog/index.html": ("../", ["changelog/"]),
    "docs/index.html": ("../", ["docs/"]),
    "privacy/index.html": ("../", []),
    "404.html": ("./", []),
}
BLOCKS = [("<!-- nav:start -->", "<!-- nav:end -->"), ("<!-- footer:start -->", "<!-- footer:end -->")]
# index.html marks its head script with <!-- head:script --> on the line before it. A new subpage may
# carry a placeholder instead: a <script> whose text says "head script".
HEAD_SCRIPT = re.compile(r"<!-- head:script -->\s*<script>(?:(?!</script>).)*</script>", re.S)
PLACEHOLDER = re.compile(r"<script>(?:(?!</script>).)*?head script(?:(?!</script>).)*?</script>", re.S)


def block(text, start, end):
    i, j = text.find(start), text.find(end)
    if i < 0 or j < i:
        raise SystemExit(f"index.html: no {start} … {end}")
    return text[i:j + len(end)]


def localise(chunk, prefix, own, current):
    out = chunk
    if prefix != "./":
        out = out.replace('href="./', f'href="{prefix}').replace('src="./', f'src="{prefix}')
    if current:
        for href in own:
            full = prefix + href
            # only links inside the nav bar and the menu (not the footer)
            out = re.sub(r'(<a href="%s")(?![^>]*aria-current)' % re.escape(full),
                         r'\1 aria-current="page"', out)
    return out


def main():
    check = "--check" in sys.argv
    home = (ROOT / "index.html").read_text(encoding="utf-8")
    nav = block(home, *BLOCKS[0])
    footer = block(home, *BLOCKS[1])
    m = HEAD_SCRIPT.search(home)
    if not m:
        raise SystemExit("index.html: no head script")
    head = m.group(0)
    bad = 0
    for name, (prefix, own) in PAGES.items():
        path = ROOT / name
        if not path.exists():
            print(f"missing: {name}")
            bad += 1
            continue
        text = path.read_text(encoding="utf-8")
        new = text
        lazy = (lambda x: x.replace("<img ", '<img loading="lazy" ')) if name == "404.html" else (lambda x: x)
        new = new.replace(block(new, *BLOCKS[0]), lazy(localise(nav, prefix, own, True)))
        new = new.replace(block(new, *BLOCKS[1]), lazy(localise(footer, prefix, own, False)))
        hm = HEAD_SCRIPT.search(new) or PLACEHOLDER.search(new)
        if not hm:
            print(f"{name}: no head script to replace")
            bad += 1
            continue
        new = new[:hm.start()] + head + new[hm.end():]
        if new != text:
            if check:
                print(f"differs: {name}")
                bad += 1
            else:
                path.write_text(new, encoding="utf-8")
                print(f"updated: {name}")
        else:
            print(f"same: {name}")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
