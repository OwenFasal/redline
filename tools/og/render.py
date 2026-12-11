#!/usr/bin/env python3
"""Render tools/og/og.html to assets/og/redline-og.png (1200 x 630) with headless Chrome.

    python3 -I tools/og/render.py [--scratch DIR]

Chrome runs headless with a throwaway profile in the scratch folder (never your own profile) and is stopped
afterwards. The page loads the site's Google Fonts, so it needs the network.
"""
import argparse, base64, os, shutil, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
from cdp import launch_chrome, new_tab, close_tab  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(HERE))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--scratch", default=None, help="folder for Chrome's throwaway profile")
    ap.add_argument("--port", type=int, default=9341)
    ap.add_argument("--out", default=os.path.join(ROOT, "assets", "og", "redline-og.png"))
    args = ap.parse_args()
    scratch = args.scratch or tempfile.mkdtemp(prefix="redline-og-")
    profile = os.path.join(scratch, "chrome-og-profile")
    chrome = launch_chrome(args.port, profile, os.path.join(scratch, "chrome-og.log"))
    try:
        t, c = new_tab(args.port)
        c.call("Page.enable")
        c.call("Emulation.setDeviceMetricsOverride", width=1200, height=630, deviceScaleFactor=1, mobile=False)
        c.call("Page.navigate", url="file://" + os.path.join(HERE, "og.html"))
        c.wait_event("Page.loadEventFired", 40)
        ok = c.ev("document.fonts.ready.then(() => Promise.all([...document.images].map((i) => i.decode()))).then(() => "
                  "[...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family + ' ' + f.style + ' ' + f.weight))")
        print("fonts loaded:", ok)
        if not ok or not any("Inter" in f for f in ok) or not any("Cormorant" in f for f in ok):
            sys.exit("the fonts did not load: not writing the image")
        c.pump(0.3)
        data = c.call("Page.captureScreenshot", format="png", clip={"x": 0, "y": 0, "width": 1200, "height": 630, "scale": 1})["data"]
        os.makedirs(os.path.dirname(args.out), exist_ok=True)
        with open(args.out, "wb") as f:
            f.write(base64.b64decode(data))
        print("wrote", args.out)
        close_tab(args.port, t)
    finally:
        chrome.kill()
        chrome.wait()
        shutil.rmtree(profile, ignore_errors=True)


if __name__ == "__main__":
    main()
