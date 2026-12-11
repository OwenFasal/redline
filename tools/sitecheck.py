"""Shared helpers for the site's static checks (tools/check_site.py, tools/check_release.py).

Stdlib only: a small HTML tree, image sizes, and the release facts from js/config.js read the way js/main.js
shows them.
"""
import json
import os
import re
import struct
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://owenfasal.github.io/redline/"
DMG = "https://github.com/OwenFasal/redline/releases/latest/download/Redline.dmg"

# Every HTML page and who owns it (the plan's file ownership).
PAGES = {
    "index.html": "site-home",
    "404.html": "site-pages",
    "features/index.html": "site-pages",
    "download/index.html": "site-pages",
    "changelog/index.html": "site-pages",
    "docs/index.html": "site-pages",
    "privacy/index.html": "site-pages",
}

VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
NOT_SHOWN = {"script", "style", "template", "noscript", "head", "title"}
BLOCKS = {"p", "li", "td", "th", "dd", "dt", "h1", "h2", "h3", "h4", "h5", "h6", "summary", "figcaption",
          "caption", "label", "button", "blockquote", "a"}


class Node:
    __slots__ = ("tag", "attrs", "children", "parent", "line")

    def __init__(self, tag, attrs, parent, line):
        self.tag, self.attrs, self.children, self.parent, self.line = tag, attrs, [], parent, line

    def text(self):
        """The text a visitor can see (script, style and the like left out), spaces collapsed."""
        out = []

        def walk(n):
            for c in n.children:
                if isinstance(c, str):
                    out.append(c)
                elif c.tag not in NOT_SHOWN:
                    walk(c)
        walk(self)
        return re.sub(r"\s+", " ", "".join(out)).strip()

    def own_text(self):
        return re.sub(r"\s+", " ", "".join(c for c in self.children if isinstance(c, str))).strip()

    def iter(self):
        for c in self.children:
            if isinstance(c, Node):
                yield c
                yield from c.iter()

    def ancestors(self):
        n = self.parent
        while n is not None:
            yield n
            n = n.parent

    def hidden_from_view(self):
        return any(a.tag in NOT_SHOWN for a in [self, *self.ancestors()])

    def classes(self):
        return (self.attrs.get("class") or "").split()


class _Builder(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node("#root", {}, None, 0)
        self.cur = self.root

    def handle_starttag(self, tag, attrs):
        n = Node(tag, {k: (v if v is not None else "") for k, v in attrs}, self.cur, self.getpos()[0])
        self.cur.children.append(n)
        if tag not in VOID:
            self.cur = n

    def handle_startendtag(self, tag, attrs):
        n = Node(tag, {k: (v if v is not None else "") for k, v in attrs}, self.cur, self.getpos()[0])
        self.cur.children.append(n)

    def handle_endtag(self, tag):
        n = self.cur
        while n is not self.root and n.tag != tag:
            n = n.parent
        if n is not self.root:
            self.cur = n.parent

    def handle_data(self, data):
        self.cur.children.append(data)


_cache = {}


def parse(rel):
    """The page at this path under the site root, as a tree (cached)."""
    if rel not in _cache:
        b = _Builder()
        with open(os.path.join(ROOT, rel), encoding="utf-8") as f:
            b.feed(f.read())
        b.close()
        _cache[rel] = b.root
    return _cache[rel]


def image_size(path):
    """(width, height) of a PNG, JPEG, WebP or SVG file, or None."""
    with open(path, "rb") as f:
        head = f.read(64)
        if head[:8] == b"\x89PNG\r\n\x1a\n":
            return struct.unpack(">II", head[16:24])
        if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
            kind = head[12:16]
            if kind == b"VP8X":
                w = int.from_bytes(head[24:27], "little") + 1
                h = int.from_bytes(head[27:30], "little") + 1
                return w, h
            if kind == b"VP8L":
                b = head[21:25]
                w = 1 + (((b[1] & 0x3F) << 8) | b[0])
                h = 1 + (((b[3] & 0xF) << 10) | (b[2] << 2) | ((b[1] & 0xC0) >> 6))
                return w, h
            if kind == b"VP8 ":
                w, h = struct.unpack("<HH", head[26:30])
                return w & 0x3FFF, h & 0x3FFF
            return None
        if head[:2] == b"\xff\xd8":
            f.seek(2)
            while True:
                m = f.read(2)
                if len(m) < 2 or m[0] != 0xFF:
                    return None
                if m[1] in (0xD8, 0x01) or 0xD0 <= m[1] <= 0xD7:
                    continue
                ln = struct.unpack(">H", f.read(2))[0]
                if m[1] in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                    h, w = struct.unpack(">xHH", f.read(5))
                    return w, h
                f.seek(ln - 2, 1)
    if path.endswith(".svg"):
        s = open(path, encoding="utf-8").read(4000)
        m = re.search(r"<svg[^>]*>", s, re.S)
        if m:
            tag = m.group(0)
            w = re.search(r'\bwidth="([\d.]+)', tag)
            h = re.search(r'\bheight="([\d.]+)', tag)
            if w and h:
                return float(w.group(1)), float(h.group(1))
            vb = re.search(r'viewBox="[\d.\-]+\s+[\d.\-]+\s+([\d.]+)\s+([\d.]+)"', tag)
            if vb:
                return float(vb.group(1)), float(vb.group(2))
    return None


# ---------- release facts (js/config.js), shown the way js/main.js shows them ----------

def _js_value(raw):
    raw = raw.strip()
    if raw == "null":
        return None
    if raw in ("true", "false"):
        return raw == "true"
    if raw.startswith('"'):
        return json.loads(raw)
    try:
        return int(raw)
    except ValueError:
        return raw


def _strip_comments(src):
    """JavaScript line comments removed, leaving "//" inside strings (URLs) alone."""
    out = []
    for line in src.split("\n"):
        quote, i = None, 0
        while i < len(line):
            ch = line[i]
            if quote:
                if ch == "\\":
                    i += 1
                elif ch == quote:
                    quote = None
            elif ch in "\"'`":
                quote = ch
            elif line.startswith("//", i):
                line = line[:i]
                break
            i += 1
        out.append(line)
    return "\n".join(out)


def load_release():
    """REDLINE_CONFIG.release from js/config.js: {"mac": {...}, "windows": {...}, "all": url, "liveCheck": ...}."""
    src = open(os.path.join(ROOT, "js", "config.js"), encoding="utf-8").read()
    m = re.search(r"\brelease\s*:\s*\{(.*?)\n  \},\n", src, re.S)
    if not m:
        raise SystemExit("js/config.js: no release block found")
    body = _strip_comments(m.group(1))
    out = {}
    for plat, block in re.findall(r"\b(\w+)\s*:\s*\{(.*?)\}", body, re.S):
        out[plat] = {k: _js_value(v) for k, v in re.findall(r"\b(\w+)\s*:\s*(\"(?:[^\"\\]|\\.)*\"|null|true|false|-?\d+)", block)}
    rest = re.sub(r"\b\w+\s*:\s*\{.*?\}", "", body, flags=re.S)
    for k, v in re.findall(r"\b(\w+)\s*:\s*(\"(?:[^\"\\]|\\.)*\"|null|true|false|-?\d+)", rest):
        out[k] = _js_value(v)
    return out


MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
          "November", "December"]


def release_value(release, path):
    """The text js/main.js puts in an element marked data-release="<path>" (None: it leaves the page's text)."""
    platform, _, key = str(path).partition(".")
    r = release.get(platform) or {}
    if not isinstance(r, dict):
        return None
    if key == "versionShort":
        m = re.match(r"^(\d+)\.(\d+)(?:\.(\d+))?", str(r.get("version") or ""))
        if not m:
            return None
        return f"{m[1]}.{m[2]}.{m[3]}" if m[3] and m[3] != "0" else f"{m[1]}.{m[2]}"
    if key == "date":
        m = re.match(r"^(\d{4})-(\d{2})-(\d{2})$", str(r.get("date") or ""))
        return f"{int(m[3])} {MONTHS[int(m[2]) - 1]} {m[1]}" if m and 1 <= int(m[2]) <= 12 else None
    if key == "size":
        s = r.get("size")
        return f"{s / 1e6:.1f} MB" if isinstance(s, int) and s > 0 else None
    v = r.get(key)
    return None if v is None or isinstance(v, (dict, list)) else str(v)
