#!/usr/bin/env python3
"""Checks that the release facts written into the pages match js/config.js. No network.

    python3 -I tools/check_release.py                       # the pages against js/config.js
    python3 -I tools/check_release.py --github release.json # and js/config.js against a saved GitHub answer
                                                            # (tools/release_info.py --save writes one)

Every element marked data-release="mac.version" (and so on) must already hold the text js/main.js would put
there, so a page reads right without JavaScript and doesn't change when the script runs. Links marked
data-release-href must already point where js/config.js says. Windows must stay planned: no version, date or
link until a checked release exists.
"""
import argparse
import json
import os
import re
import sys
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sitecheck import DMG, PAGES, parse, load_release, release_value  # noqa: E402

problems, notes = [], []


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--github", help="a saved answer from api.github.com/repos/OwenFasal/redline/releases/latest")
    args = ap.parse_args()
    rel = load_release()
    mac, win = rel.get("mac") or {}, rel.get("windows") or {}

    # js/config.js on its own
    if mac.get("url") != DMG:
        problems.append(f"config mac.url is {mac.get('url')!r}, must be exactly {DMG}")
    if not re.fullmatch(r"\d+\.\d+\.\d+", str(mac.get("version"))):
        problems.append(f"config mac.version {mac.get('version')!r} isn't x.y.z")
    if mac.get("tag") != "v" + str(mac.get("version")):
        problems.append(f"config mac.tag {mac.get('tag')!r} isn't v + version")
    if mac.get("notes") != f"https://github.com/OwenFasal/redline/releases/tag/{mac.get('tag')}":
        problems.append(f"config mac.notes {mac.get('notes')!r} isn't the tag's page")
    if mac.get("checksums") and f"/releases/download/{mac.get('tag')}/" not in mac["checksums"]:
        problems.append(f"config mac.checksums {mac.get('checksums')!r} isn't by the tag's own URL")
    if not re.fullmatch(r"[0-9a-f]{64}", str(mac.get("sha256"))):
        problems.append("config mac.sha256 isn't 64 hex digits")
    try:
        datetime.strptime(str(mac.get("date")), "%Y-%m-%d")
    except ValueError:
        problems.append(f"config mac.date {mac.get('date')!r} isn't YYYY-MM-DD")
    if win.get("status") != "planned":
        notes.append(f"config windows.status is {win.get('status')!r}: only after a Windows build passed its release checks")
    else:
        for k in ("version", "date", "url"):
            if win.get(k) is not None:
                problems.append(f"config windows.{k} is {win.get(k)!r}; while planned it must be null")
        if win.get("label") != "Planned":
            problems.append(f"config windows.label is {win.get('label')!r}, not 'Planned'")

    # the pages against js/config.js
    checked = 0
    for page in PAGES:
        for n in parse(page).iter():
            path = n.attrs.get("data-release")
            if path:
                want = release_value(rel, path)
                have = n.text()
                checked += 1
                if want is None:
                    problems.append(f"{page}:{n.line}: data-release={path!r} has no value in js/config.js")
                elif have != want:
                    problems.append(f"{page}:{n.line}: data-release={path!r} reads {have!r}, js/config.js gives {want!r}")
            hpath = n.attrs.get("data-release-href")
            if hpath:
                plat, _, key = hpath.partition(".")
                want = (rel.get(plat) or {}).get(key) if key else rel.get(plat)
                checked += 1
                if not isinstance(want, str) or not want.startswith("https://"):
                    problems.append(f"{page}:{n.line}: data-release-href={hpath!r} has no https value in js/config.js")
                elif n.attrs.get("href") != want:
                    problems.append(f"{page}:{n.line}: data-release-href={hpath!r} links {n.attrs.get('href')!r}, js/config.js gives {want!r}")
        # JSON-LD: version, size, download
        for n in parse(page).iter():
            if n.tag == "script" and n.attrs.get("type") == "application/ld+json":
                data = json.loads("".join(c for c in n.children if isinstance(c, str)))
                for item in (data if isinstance(data, list) else data.get("@graph", [data])):
                    if item.get("@type") == "SoftwareApplication":
                        checked += 1
                        if item.get("softwareVersion") != mac.get("version"):
                            problems.append(f"{page}: JSON-LD softwareVersion {item.get('softwareVersion')!r} isn't {mac.get('version')!r}")
                        if "fileSize" in item and item["fileSize"] != release_value(rel, "mac.size"):
                            problems.append(f"{page}: JSON-LD fileSize {item['fileSize']!r} isn't {release_value(rel, 'mac.size')!r}")
                        if "downloadUrl" in item and item["downloadUrl"] != DMG:
                            problems.append(f"{page}: JSON-LD downloadUrl {item['downloadUrl']!r}")
    # The changelog's newest entry is the config's version
    cl = parse("changelog/index.html")
    tag_id = "v" + str(mac.get("version")).replace(".", "-")
    if not any(n.attrs.get("id") == tag_id for n in cl.iter()):
        problems.append(f"changelog/index.html has no entry #{tag_id} for version {mac.get('version')}")

    # js/config.js against a saved GitHub answer
    if args.github:
        g = json.load(open(args.github, encoding="utf-8"))
        assets = {a.get("name"): a for a in g.get("assets") or []}
        dmg = assets.get("Redline.dmg") or {}
        published = datetime.strptime(g.get("published_at", ""), "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
        facts = {
            "tag": (g.get("tag_name"), mac.get("tag")),
            "date (UTC)": (published.strftime("%Y-%m-%d"), mac.get("date")),
            "size": (dmg.get("size"), mac.get("size")),
            "sha256": ((dmg.get("digest") or "").removeprefix("sha256:"), mac.get("sha256")),
            "checksums": (assets.get("SHA256SUMS", {}).get("browser_download_url"), mac.get("checksums")),
        }
        for k, (gh, cfg) in facts.items():
            if gh != cfg:
                problems.append(f"GitHub's {k} is {gh!r}, js/config.js has {cfg!r}")
        if g.get("draft") or g.get("prerelease"):
            problems.append("the saved release is a draft or pre-release")
        notes.append(f"compared with {os.path.basename(args.github)}: {', '.join(facts)}")

    for n in notes:
        print("note ", n)
    for p in problems:
        print("FAIL ", p)
    print(f"{checked} release facts on the pages checked; {len(problems)} problem(s)")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
