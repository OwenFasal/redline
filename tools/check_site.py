#!/usr/bin/env python3
"""Static checks for the website: no network, no browser, nothing written.

    python3 -I tools/check_site.py        # exit 1 if anything failed

  shared     the nav and footer are the same on every page (tools/sync_shared.py --check)
  links      every link, image, stylesheet and script resolves, #anchors included
  origins    the pages load nothing from outside, fonts included (links to other sites are listed)
  wording    "RedLine" everywhere visible, no installer names, no test links, no placeholders
  delete     no page says Delete Account isn't available (it works since 2026-12-11)
  download   every disk-image link is exactly the Mac download URL
  images     alt text, width and height, files that exist, at their real shape
  head       title, description, canonical, og: and twitter: tags (404: noindex)
  json-ld    parses, and its version, size and download match js/config.js
  sitemap    the published pages, each a real file
  storage    no localStorage, sessionStorage, indexedDB or cookies in js/
  windows    every mention of Windows is labelled planned (the trademark line excepted)
  ids        no duplicate ids; new-tab links carry rel="noopener"

Each failure names the page's owner (index.html is site-home's).
"""
import json
import os
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from urllib.parse import urlsplit, unquote

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sitecheck import ROOT, SITE, DMG, PAGES, BLOCKS, parse, image_size, load_release, release_value  # noqa: E402

RESOURCE_HOSTS: set[str] = set()   # none: the fonts are served from assets/fonts since 2026-12-11
CONTAINERS = {"section", "article", "aside", "details", "header", "footer", "main", "figure", "tr", "li", "dl"}

results = []


def ok(group, msg):
    results.append((True, group, msg))


def fail(group, msg, page=None):
    owner = f" [{PAGES.get(page, 'site-pages')}]" if page else ""
    results.append((False, group, msg + owner))


def page_url(rel):
    """The published address of a page file."""
    return SITE + (rel[:-len("index.html")] if rel.endswith("index.html") else rel)


def resolve(rel, href):
    """(file path under ROOT, fragment) for a link on page `rel`, or None for outside links."""
    parts = urlsplit(href)
    if parts.scheme or href.startswith("//"):
        return None
    base = os.path.dirname(rel)
    path = unquote(parts.path)
    if path == "":
        target = rel
    else:
        # "/redline/…" is the site root on github.io (404.html's <noscript> CSS uses it, for missing addresses at any depth)
        target = os.path.normpath(os.path.join(base, path)) if not path.startswith("/") else path.lstrip("/").removeprefix("redline/")
        if href.split("#")[0].split("?")[0].endswith("/") or os.path.isdir(os.path.join(ROOT, target)):
            target = os.path.join(target, "index.html")
    return target, parts.fragment


def ids_of(rel):
    root = parse(rel)
    return {n.attrs["id"] for n in root.iter() if "id" in n.attrs}


def check_shared():
    r = subprocess.run([sys.executable, "-I", os.path.join(ROOT, "tools", "sync_shared.py"), "--check"],
                       capture_output=True, text=True)
    if r.returncode == 0:
        ok("shared", "nav and footer match index.html on every page")
    else:
        fail("shared", "sync_shared.py --check: " + (r.stdout + r.stderr).strip().replace("\n", " | "))


def check_links_and_origins():
    outside = {}
    for rel in PAGES:
        root = parse(rel)
        for n in root.iter():
            refs = []
            for attr in ("href", "src"):
                if attr in n.attrs:
                    refs.append((attr, n.attrs[attr]))
            for attr in ("srcset", "imagesrcset"):
                if attr in n.attrs:
                    refs += [(attr, c.strip().split()[0]) for c in n.attrs[attr].split(",") if c.strip()]
            for attr, v in refs:
                where = f"{rel}:{n.line} <{n.tag} {attr}={v!r}>"
                if v.startswith(("javascript:", "data:")) and n.tag == "a":
                    fail("links", f"{where}: script or data link", rel)
                    continue
                if v.startswith(("mailto:", "tel:")):
                    continue
                if v in ("", "#"):
                    fail("links", f"{where}: empty link", rel)
                    continue
                parts = urlsplit(v)
                if parts.scheme in ("http", "https") or v.startswith("//"):
                    host = parts.hostname or ""
                    if parts.scheme == "http":
                        fail("links", f"{where}: http, not https", rel)
                    is_resource = n.tag in ("img", "script", "source", "iframe", "video", "audio") or (
                        n.tag == "link" and not set(n.attrs.get("rel", "").split()) & {"canonical", "alternate"})
                    if is_resource and host not in RESOURCE_HOSTS:
                        fail("origins", f"{where}: loads from {host}", rel)
                    if n.tag == "a":
                        outside.setdefault(host, set()).add(rel)
                    if v.startswith(SITE):
                        r = resolve(rel, "/" + v[len(SITE):])
                        if r and not os.path.isfile(os.path.join(ROOT, r[0])):
                            fail("links", f"{where}: {r[0]} doesn't exist", rel)
                    continue
                r = resolve(rel, v)
                if not r:
                    continue
                target, frag = r
                if not os.path.isfile(os.path.join(ROOT, target)):
                    fail("links", f"{where}: {target} doesn't exist", rel)
                    continue
                if frag and target.endswith(".html") and frag not in ids_of(target):
                    fail("links", f"{where}: no id {frag!r} in {target}", rel)
    ok("links", "checked every href, src and srcset on " + ", ".join(PAGES))
    ok("origins", "links to other sites (for review): " + "; ".join(
        f"{h} ({', '.join(sorted(p))})" for h, p in sorted(outside.items())))


def visible_strings(rel):
    """(where, text) pairs a visitor can see or hear: text, titles, alt and aria text, meta text, copy text."""
    root = parse(rel)
    out = []
    for n in root.iter():
        if n.tag == "title":
            out.append((f"{rel}:{n.line} <title>", n.own_text()))
        if n.tag == "meta" and (n.attrs.get("name") in ("description", "twitter:title", "twitter:description")
                                or n.attrs.get("property", "").startswith("og:")) and "content" in n.attrs:
            if not n.attrs.get("property", "").startswith(("og:image", "og:url")) or n.attrs.get("property") == "og:image:alt":
                out.append((f"{rel}:{n.line} <meta {n.attrs.get('name') or n.attrs.get('property')}>", n.attrs["content"]))
        for attr in ("alt", "aria-label", "title", "placeholder", "aria-description"):
            if attr in n.attrs and n.attrs[attr]:
                out.append((f"{rel}:{n.line} <{n.tag} {attr}>", n.attrs[attr]))
        if "data-copy" in n.attrs and not n.attrs["data-copy"].startswith(("#", "release:")) and n.attrs["data-copy"] != "url":
            out.append((f"{rel}:{n.line} <{n.tag} data-copy>", n.attrs["data-copy"]))
        if not n.hidden_from_view():
            t = n.own_text()
            if t:
                out.append((f"{rel}:{n.line} <{n.tag}>", t))
        if n.tag == "script" and n.attrs.get("type") == "application/ld+json":
            out.append((f"{rel}:{n.line} JSON-LD", n.own_text()))
    return out


FORBIDDEN = [
    (re.compile(r"\bRedline\b(?!\.dmg)"), 'the old spelling "Redline"'),
    (re.compile(r"Setup\.exe|\.msi\b|\.exe\b|RedLine-win", re.I), "an installer name"),
    (re.compile(r"tested on (a )?(Windows|PC)|ran on Windows|runs on Windows (today|now)", re.I), "a Windows test claim"),
    (re.compile(r"buy\.stripe\.com|donate\.stripe\.com|test_[A-Za-z0-9]{8,}"), "a Stripe link"),
    (re.compile(r"lorem ipsum|\bTODO\b|\bFIXME\b|\bTBD\b|\bXXX\b", re.I), "a placeholder"),
]


def check_wording():
    bad = 0
    for rel in PAGES:
        for where, text in visible_strings(rel):
            for rx, what in FORBIDDEN:
                m = rx.search(text)
                if m:
                    bad += 1
                    fail("wording", f"{where}: {what}: …{text[max(0, m.start() - 40):m.end() + 40]}…", rel)
    # Text that scripts put on the page
    for js in sorted(os.listdir(os.path.join(ROOT, "js"))):
        if not js.endswith(".js"):
            continue
        src = open(os.path.join(ROOT, "js", js), encoding="utf-8").read()
        for i, line in enumerate(src.split("\n"), 1):
            for s in re.findall(r'"([^"\\]*(?:\\.[^"\\]*)*)"|\'([^\'\\]*(?:\\.[^\'\\]*)*)\'|`([^`]*)`', line):
                s = next(x for x in s if x) if any(s) else ""
                if re.search(r"\bRedline\b(?!\.dmg)", s) and "REDLINE_CONFIG" not in s:
                    bad += 1
                    owner = "site-hud" if js == "hud.js" else "site-pages" if js == "pages.js" else "site-home"
                    results.append((False, "wording", f"js/{js}:{i}: the old spelling in a string: {s[:80]!r} [{owner}]"))
    if not bad:
        ok("wording", "RedLine everywhere visible; no installer names, Windows test claims, Stripe links or placeholders")


DELETE_RX = re.compile(r"Delete Account|delet(e|es|ing) (your|my|an|the|their) account|account deletion|Deleting an account", re.I)
# "Not available yet" and its kin: needs "yet" or deploy wording, so a true "isn't available while offline" passes.
SAID_UNAVAILABLE_RX = re.compile(
    r"\b(isn't|is not|aren't|are not|not) (yet available|available yet)\b|(^|[.!?:]\s+)not yet\b[.,:;!]"
    r"|\b(isn't|is not|not|hasn't been|has not been) (yet )?(deployed|switched on)\b|\bcoming soon\b"
    r"|\b(doesn't|does not) \w+ yet\b", re.I)
UNAVAILABLE_BADGES = {"badge-na", "badge-planned"}


def said_unavailable(node):
    if SAID_UNAVAILABLE_RX.search(node.text()):
        return True
    return any(UNAVAILABLE_BADGES & set(d.classes()) for d in [node, *node.iter()])


def check_delete():
    n_found = bad = 0
    for rel in PAGES:
        root = parse(rel)
        for n in root.iter():
            if n.hidden_from_view() or n.tag not in BLOCKS | {"div", "span", "strong", "b", "em"}:
                continue
            t = n.own_text()
            if not t or not DELETE_RX.search(n.text()) or not DELETE_RX.search(t + " " + " ".join(
                    c.text() for c in n.children if not isinstance(c, str) and c.tag in ("strong", "b", "em", "span", "code"))):
                continue
            n_found += 1
            # The delete-account function is deployed (2026-12-11), so deleting is never "not available yet".
            # A heading's or a FAQ question's answer is the next block, so that is read too.
            scope = [n]
            if n.tag in ("h1", "h2", "h3", "h4", "h5", "h6", "summary") and n.parent:
                kids = [c for c in n.parent.children if not isinstance(c, str)]
                i = kids.index(n)
                if i + 1 < len(kids):
                    scope.append(kids[i + 1])
            if any(said_unavailable(s) for s in scope):
                bad += 1
                fail("delete", f"{rel}:{n.line} <{n.tag}>: account deletion said to be unavailable: {t[:120]!r}", rel)
    if not bad:
        ok("delete", f"{n_found} mentions of deleting an account checked")


def check_download():
    count = 0
    for rel in PAGES:
        for n in parse(rel).iter():
            href = n.attrs.get("href", "")
            if ".dmg" in href.lower():
                count += 1
                if href != DMG:
                    fail("download", f"{rel}:{n.line}: disk-image link isn't the exact URL: {href}", rel)
            if n.attrs.get("data-release-href") == "mac.url" and href != DMG:
                fail("download", f"{rel}:{n.line}: data-release-href=mac.url with href {href}", rel)
    dl = [n for n in parse("download/index.html").iter() if n.attrs.get("href") == DMG]
    if not dl:
        fail("download", "download/index.html has no link to the Mac disk image", "download/index.html")
    ok("download", f"{count} disk-image links, all {DMG}")


def check_images():
    count = 0
    for rel in PAGES:
        for n in parse(rel).iter():
            if n.tag not in ("img", "source"):
                continue
            where = f"{rel}:{n.line} <{n.tag} {n.attrs.get('src') or n.attrs.get('srcset', '')[:50]}>"
            files = []
            if n.tag == "img":
                count += 1
                if "alt" not in n.attrs:
                    fail("images", f"{where}: no alt attribute", rel)
                w, h = n.attrs.get("width"), n.attrs.get("height")
                if not (w and h and w.isdigit() and h.isdigit()):
                    fail("images", f"{where}: width and height attributes missing", rel)
                    w = h = None
                if "src" in n.attrs:
                    files.append(n.attrs["src"])
            for c in (n.attrs.get("srcset") or "").split(","):
                if c.strip():
                    files.append(c.strip().split()[0])
            for f in files:
                r = resolve(rel, f)
                if not r:
                    continue
                path = os.path.join(ROOT, r[0])
                if not os.path.isfile(path):
                    continue  # reported by the links check
                size = image_size(path)
                if n.tag == "img" and w and h and size and not f.endswith(".svg"):
                    a, b = int(w) / int(h), size[0] / size[1]
                    if abs(a - b) / b > 0.015:
                        fail("images", f"{where}: {f} is {size[0]}x{size[1]}, the page says {w}x{h}", rel)
    ok("images", f"{count} images: alt, width and height, files and shapes")


def check_head():
    release = load_release()
    for rel in PAGES:
        root = parse(rel)
        metas = {}
        for n in root.iter():
            if n.tag == "meta":
                k = n.attrs.get("name") or n.attrs.get("property")
                if k:
                    metas.setdefault(k, []).append(n.attrs.get("content", ""))
        titles = [n for n in root.iter() if n.tag == "title"]
        canon = [n.attrs.get("href") for n in root.iter() if n.tag == "link" and "canonical" in n.attrs.get("rel", "").split()]
        if len(titles) != 1 or not titles[0].own_text():
            fail("head", f"{rel}: needs exactly one non-empty <title>", rel)
        if not metas.get("description"):
            fail("head", f"{rel}: no meta description", rel)
        if rel == "404.html":
            if not any("noindex" in v for v in metas.get("robots", [])):
                fail("head", "404.html: no robots noindex", rel)
            if canon:
                fail("head", "404.html: has a canonical link", rel)
            continue
        url = page_url(rel)
        if canon != [url]:
            fail("head", f"{rel}: canonical {canon} isn't [{url}]", rel)
        if metas.get("og:url") != [url]:
            fail("head", f"{rel}: og:url {metas.get('og:url')} isn't {url}", rel)
        for k in ("og:title", "og:description", "og:type", "og:site_name", "og:image", "og:image:alt", "twitter:card"):
            if not metas.get(k) or not metas[k][0]:
                fail("head", f"{rel}: no {k}", rel)
        img = (metas.get("og:image") or [""])[0]
        if img:
            if not img.startswith(SITE):
                fail("head", f"{rel}: og:image {img} isn't on the site", rel)
            else:
                path = os.path.join(ROOT, img[len(SITE):])
                size = image_size(path) if os.path.isfile(path) else None
                if not size:
                    fail("head", f"{rel}: og:image {img} doesn't exist", rel)
                elif [str(size[0])] != metas.get("og:image:width") or [str(size[1])] != metas.get("og:image:height"):
                    fail("head", f"{rel}: og:image is {size}, the tags say {metas.get('og:image:width')}x{metas.get('og:image:height')}", rel)
        if not any(n.tag == "link" and "manifest" in n.attrs.get("rel", "").split() for n in root.iter()):
            fail("head", f"{rel}: no web manifest link", rel)
        # JSON-LD
        for n in root.iter():
            if n.tag == "script" and n.attrs.get("type") == "application/ld+json":
                try:
                    data = json.loads(n.own_text() or "".join(c for c in n.children if isinstance(c, str)))
                except json.JSONDecodeError as e:
                    fail("json-ld", f"{rel}:{n.line}: doesn't parse: {e}", rel)
                    continue
                for item in (data if isinstance(data, list) else data.get("@graph", [data])):
                    if item.get("@type") == "SoftwareApplication":
                        mac = release["mac"]
                        if item.get("softwareVersion") not in (None, mac["version"]):
                            fail("json-ld", f"{rel}: softwareVersion {item.get('softwareVersion')} isn't {mac['version']}", rel)
                        if item.get("downloadUrl") not in (None, DMG):
                            fail("json-ld", f"{rel}: downloadUrl {item.get('downloadUrl')}", rel)
                        if item.get("fileSize") not in (None, release_value(release, "mac.size")):
                            fail("json-ld", f"{rel}: fileSize {item.get('fileSize')}", rel)
                        if "windows" in json.dumps(item).lower():
                            fail("json-ld", f"{rel}: mentions Windows", rel)
                        ok("json-ld", f"{rel}: SoftwareApplication, version {item.get('softwareVersion')}")
    ok("head", "titles, descriptions, canonical, og: and twitter: tags")


def check_sitemap():
    path = os.path.join(ROOT, "sitemap.xml")
    try:
        tree = ET.parse(path)
    except (OSError, ET.ParseError) as e:
        fail("sitemap", f"sitemap.xml: {e}")
        return
    ns = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    locs = [u.findtext("s:loc", namespaces=ns) for u in tree.getroot().findall("s:url", ns)]
    want = [page_url(p) for p in PAGES if p != "404.html"]
    if sorted(locs) != sorted(want):
        fail("sitemap", f"sitemap.xml lists {sorted(locs)}, the pages are {sorted(want)}")
    for u in tree.getroot().findall("s:url", ns):
        lm = u.findtext("s:lastmod", namespaces=ns)
        if lm and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", lm):
            fail("sitemap", f"sitemap.xml: lastmod {lm}")
    ok("sitemap", f"{len(locs)} pages")


def check_storage():
    found = 0
    for js in sorted(os.listdir(os.path.join(ROOT, "js"))):
        if js.endswith(".js"):
            src = open(os.path.join(ROOT, "js", js), encoding="utf-8").read()
            for i, line in enumerate(src.split("\n"), 1):
                if re.search(r"\b(localStorage|sessionStorage|indexedDB)\b|document\.cookie|\bcaches\.open", line):
                    found += 1
                    results.append((False, "storage", f"js/{js}:{i}: {line.strip()[:100]}"))
    if not found:
        ok("storage", "no storage or cookies in js/")


def check_windows():
    count = 0
    for rel in PAGES:
        root = parse(rel)
        for n in root.iter():
            if n.hidden_from_view():
                continue
            t = n.own_text()
            if not re.search(r"\bWindows\b", t):
                continue
            count += 1
            if re.search(r"trademark", n.text(), re.I):
                continue
            node, labelled = n, False
            while node is not None:
                if re.search(r"\bplanned\b", node.text(), re.I):
                    labelled = True
                    break
                if node.tag in ("section", "article", "main", "body"):
                    break
                node = node.parent
            if not labelled:
                fail("windows", f"{rel}:{n.line} <{n.tag}>: Windows without 'planned' nearby: {t[:120]!r}", rel)
    for rel in PAGES:
        for where, text in visible_strings(rel):
            if ("<title>" in where or "<meta" in where) and re.search(r"\bWindows\b", text) \
                    and not re.search(r"\bplanned\b", text, re.I):
                fail("windows", f"{where}: Windows in a title or description without 'planned'", rel)
    ok("windows", f"{count} mentions of Windows checked")


def check_ids():
    for rel in PAGES:
        seen = {}
        for n in parse(rel).iter():
            i = n.attrs.get("id")
            if i is not None:
                if i in seen:
                    fail("ids", f"{rel}:{n.line}: id {i!r} also on line {seen[i]}", rel)
                seen[i] = n.line
            if n.tag == "a" and n.attrs.get("target") == "_blank" and "noopener" not in n.attrs.get("rel", ""):
                fail("ids", f"{rel}:{n.line}: target=_blank without rel=noopener", rel)
            if n.tag == "img" and "hud.js" in n.attrs.get("src", ""):
                pass
        uses_hud = any(n.tag == "script" and n.attrs.get("src", "").endswith("hud.js") for n in parse(rel).iter())
        if uses_hud and "Simulated readings" not in parse(rel).text():
            fail("ids", f"{rel}: the live HUD demo isn't labelled Simulated readings", rel)
    ok("ids", "unique ids, safe new-tab links, the demo HUD labelled")


def check_versions():
    """Every page asks for the site's own CSS and JS with the same ?v= (bumped at each publish of the site)."""
    seen = {}
    for rel in PAGES:
        for n in parse(rel).iter():
            v = n.attrs.get("href") if n.tag == "link" and n.attrs.get("rel") == "stylesheet" else n.attrs.get("src") if n.tag == "script" else None
            if not v or urlsplit(v).scheme or v.startswith("//"):
                continue
            q = urlsplit(v).query
            if not q.startswith("v="):
                fail("versions", f"{rel}:{n.line}: {v} has no ?v=", rel)
                continue
            seen.setdefault(q, set()).add(rel)
    if len(seen) > 1:
        fail("versions", "pages ask for different versions: " + "; ".join(f"{q} ({', '.join(sorted(r))})" for q, r in seen.items()))
    elif seen:
        ok("versions", f"every page's CSS and JS carry ?{next(iter(seen))}")


def main():
    for fn in (check_shared, check_links_and_origins, check_wording, check_delete, check_download, check_images,
               check_head, check_sitemap, check_storage, check_windows, check_ids, check_versions):
        try:
            fn()
        except Exception as e:  # a broken check is a failure, not a crash
            fail(fn.__name__, f"the check itself failed: {type(e).__name__}: {e}")
    bad = [r for r in results if not r[0]]
    for good, group, msg in results:
        print(f"{'ok  ' if good else 'FAIL'} {group:9} {msg}")
    print(f"\n{len(results) - len(bad)} ok, {len(bad)} failed")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
