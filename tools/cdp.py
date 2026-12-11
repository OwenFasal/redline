"""A small Chrome DevTools Protocol client (Python standard library only).

Used by tools/check_browser.py and tools/og/render.py. Chrome is started headless with a
throwaway profile (launch_chrome), never the user's own.
"""
import base64
import json
import os
import socket
import struct
import subprocess
import time
import urllib.request

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"


class CDP:
    def __init__(self, ws_url):
        assert ws_url.startswith("ws://")
        hostport, path = ws_url[5:].split("/", 1)
        host, port = hostport.split(":")
        self.s = socket.create_connection((host, int(port)))
        key = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall((f"GET /{path} HTTP/1.1\r\nHost: {hostport}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                        f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode())
        resp = b""
        while b"\r\n\r\n" not in resp:
            resp += self.s.recv(1)
        assert b" 101 " in resp.split(b"\r\n")[0], resp
        self.buf = b""
        self.id = 0
        self.events = []        # events nobody handled, in order
        self.responses = {}     # answers that arrived while waiting for another one
        self.handlers = {}      # method -> fn(params), called as the event arrives

    def _recvn(self, n):
        while len(self.buf) < n:
            chunk = self.s.recv(1 << 16)
            if not chunk:
                raise EOFError
            self.buf += chunk
        out, self.buf = self.buf[:n], self.buf[n:]
        return out

    def _read(self):
        msg = b""
        while True:
            b1, b2 = self._recvn(2)
            fin, op = b1 & 0x80, b1 & 0x0F
            n = b2 & 0x7F
            if n == 126:
                n = struct.unpack(">H", self._recvn(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", self._recvn(8))[0]
            if b2 & 0x80:
                self._recvn(4)
            data = self._recvn(n)
            if op == 8:
                raise EOFError
            if op in (0, 1, 2):
                msg += data
            if fin and op in (0, 1, 2):
                return json.loads(msg)

    def _send(self, obj):
        data = json.dumps(obj).encode()
        hdr = bytearray([0x81])
        n = len(data)
        if n < 126:
            hdr.append(0x80 | n)
        elif n < 65536:
            hdr.append(0x80 | 126)
            hdr += struct.pack(">H", n)
        else:
            hdr.append(0x80 | 127)
            hdr += struct.pack(">Q", n)
        mask = os.urandom(4)
        hdr += mask
        self.s.sendall(bytes(hdr) + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))

    def _dispatch(self, m):
        if "id" in m:
            self.responses[m["id"]] = m
        elif m.get("method") in self.handlers:
            self.handlers[m["method"]](m.get("params", {}))
        else:
            self.events.append(m)

    def call(self, method, **params):
        self.id += 1
        my = self.id
        self._send({"id": my, "method": method, "params": params})
        while my not in self.responses:
            self._dispatch(self._read())
        m = self.responses.pop(my)
        if "error" in m:
            raise RuntimeError(f"{method}: {m['error']}")
        return m.get("result", {})

    def pump(self, seconds):
        end = time.time() + seconds
        self.s.settimeout(0.05)
        try:
            while time.time() < end:
                try:
                    self._dispatch(self._read())
                except socket.timeout:
                    pass
        finally:
            self.s.settimeout(None)

    def wait_event(self, method, timeout=20):
        end = time.time() + timeout
        self.s.settimeout(0.05)
        try:
            while time.time() < end:
                for i, e in enumerate(self.events):
                    if e.get("method") == method:
                        return self.events.pop(i)
                try:
                    self._dispatch(self._read())
                except socket.timeout:
                    pass
        finally:
            self.s.settimeout(None)
        raise TimeoutError(method)

    def ev(self, expr, await_promise=True):
        r = self.call("Runtime.evaluate", expression=expr, returnByValue=True, awaitPromise=await_promise)
        if "exceptionDetails" in r:
            d = r["exceptionDetails"]
            raise RuntimeError(f"{expr[:80]}: {d.get('text')} {d.get('exception', {}).get('description', '')}")
        return r.get("result", {}).get("value")


def launch_chrome(port, profile, log):
    """Headless Chrome with its own throwaway profile. Returns the process; stop it with .kill()."""
    os.makedirs(profile, exist_ok=True)
    p = subprocess.Popen([CHROME, "--headless=new", f"--remote-debugging-port={port}", f"--user-data-dir={profile}",
                          "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--mute-audio",
                          "--force-color-profile=srgb", "--disable-background-timer-throttling",
                          "--disable-renderer-backgrounding", "--disable-extensions", "about:blank"],
                         stdout=open(log, "w"), stderr=subprocess.STDOUT, start_new_session=True)
    for _ in range(150):
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{port}/json/version", timeout=1)
            return p
        except Exception:
            time.sleep(0.2)
    p.kill()
    raise RuntimeError("Chrome did not start")


def new_tab(port):
    t = json.load(urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{port}/json/new?about:blank", method="PUT")))
    return t, CDP(t["webSocketDebuggerUrl"])


def close_tab(port, t):
    try:
        urllib.request.urlopen(f"http://127.0.0.1:{port}/json/close/{t['id']}")
    except Exception:
        pass
