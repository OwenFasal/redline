#!/usr/bin/env python3
"""Prints the facts of RedLine's latest GitHub release, ready to paste into js/config.js. Run it by hand.

    python3 -I tools/release_info.py                 # asks api.github.com (one request, no sign-in)
    python3 -I tools/release_info.py --tag v2.0.0    # a given release
    python3 -I tools/release_info.py --file r.json   # a saved answer, no network
    python3 -I tools/release_info.py --save r.json   # also keep the answer, for check_release.py --github

It checks the answer: a v-tag, not a draft or pre-release, an uploaded Redline.dmg at the tag's own address with
a size and a SHA-256 digest. The website itself never asks GitHub; these facts are pasted in at release time.
Then compare:
python3 -I tools/check_release.py --github r.json
"""
import argparse
import json
import re
import sys
import urllib.request
from datetime import datetime, timezone

API = "https://api.github.com/repos/OwenFasal/redline/releases"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag")
    ap.add_argument("--file")
    ap.add_argument("--save")
    args = ap.parse_args()
    if args.file:
        raw = open(args.file, encoding="utf-8").read()
    else:
        url = f"{API}/tags/{args.tag}" if args.tag else f"{API}/latest"
        req = urllib.request.Request(url, headers={"Accept": "application/vnd.github+json",
                                                  "User-Agent": "redline-website-tools"})
        with urllib.request.urlopen(req, timeout=15) as r:
            raw = r.read().decode("utf-8")
    if args.save:
        with open(args.save, "w", encoding="utf-8") as f:
            f.write(raw)
    g = json.loads(raw)
    problems = []
    tag = g.get("tag_name") or ""
    if not re.fullmatch(r"v\d+\.\d+(\.\d+)?", tag):
        problems.append(f"tag {tag!r} isn't v + a version")
    if g.get("draft") or g.get("prerelease"):
        problems.append("a draft or pre-release: installed copies never see it")
    assets = {a.get("name"): a for a in g.get("assets") or []}
    dmg = assets.get("Redline.dmg")
    sha = ""
    if not dmg:
        problems.append("no asset named exactly Redline.dmg")
    else:
        if dmg.get("state") != "uploaded":
            problems.append(f"Redline.dmg is {dmg.get('state')!r}, not uploaded")
        if dmg.get("browser_download_url") != f"https://github.com/OwenFasal/redline/releases/download/{tag}/Redline.dmg":
            problems.append(f"Redline.dmg's address is {dmg.get('browser_download_url')!r}")
        if not dmg.get("size"):
            problems.append("Redline.dmg has no size")
        m = re.fullmatch(r"sha256:([0-9a-f]{64})", dmg.get("digest") or "")
        sha = m.group(1) if m else ""
        if not m:
            problems.append(f"Redline.dmg has no SHA-256 digest ({dmg.get('digest')!r})")
    published = g.get("published_at") or ""
    try:
        when = datetime.strptime(published, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    except ValueError:
        when = None
        problems.append(f"published_at {published!r} isn't a time")
    sums = assets.get("SHA256SUMS")
    print(f"release   {g.get('name')!r}, tag {tag}, published {published} (UTC)")
    for a in g.get("assets") or []:
        print(f"asset     {a.get('name')}: {a.get('size')} bytes, {a.get('state')}, {a.get('digest')}")
    others = [a.get("name") for a in g.get("assets") or [] if a.get("name") not in ("Redline.dmg", "SHA256SUMS")]
    if others:
        print(f"note      other assets: {others}. The website shows only the Mac download until the plan says otherwise.")
    print("\njs/config.js, release.mac:")
    print(f'  version: "{tag[1:]}",')
    print(f'  tag: "{tag}",')
    print(f'  date: "{when.strftime("%Y-%m-%d") if when else "?"}",  // published_at {published}')
    print(f'  size: {dmg.get("size") if dmg else "?"},  // bytes, shown "{dmg["size"] / 1e6:.1f} MB"' if dmg and dmg.get("size") else "  size: ?,")
    print(f'  sha256: "{sha}",')
    print(f'  notes: "https://github.com/OwenFasal/redline/releases/tag/{tag}",')
    if sums:
        print(f'  checksums: "{sums.get("browser_download_url")}",')
    else:
        print("  checksums: null,  // this release has no SHA256SUMS")
    print("  (build: from the app's CURRENT_PROJECT_VERSION; url stays the latest/download address)")
    for p in problems:
        print("FAIL     ", p)
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
