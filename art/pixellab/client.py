"""PixelLab API v2 client for the offline art pipeline.

The key comes from $PIXELLAB_SECRET or ~/.config/ifb/pixellab.env (PIXELLAB_SECRET=..., chmod 600). It is sent only in
the Authorization header and never printed or written anywhere else. The site itself never calls PixelLab: only the
finished PNGs under client/public/art/ are committed and served.
"""
import base64, json, os, pathlib, time, urllib.error, urllib.request

BASE = 'https://api.pixellab.ai/v2'
KEY_FILES = [pathlib.Path.home() / '.config/ccp/pixellab.env', pathlib.Path.home() / '.config/ifb/pixellab.env']


def _key() -> str:
    k = os.environ.get('PIXELLAB_SECRET')
    for f in KEY_FILES:
        if k:
            break
        if f.exists():
            for line in f.read_text().splitlines():
                if line.startswith('PIXELLAB_SECRET='):
                    k = line.split('=', 1)[1].strip()
    if not k:
        raise SystemExit('No PixelLab key: set PIXELLAB_SECRET or write ~/.config/ccp/pixellab.env')
    return k


class Client:
    def call(self, method: str, path: str, body=None, timeout=180, busy_wait=1800) -> dict:
        """One API call. HTTP 429 (too many jobs at once) waits and retries, up to `busy_wait` seconds."""
        t0, pause = time.time(), 10
        while True:
            req = urllib.request.Request(
                BASE + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                headers={'Authorization': f'Bearer {_key()}', 'Content-Type': 'application/json'})
            try:
                with urllib.request.urlopen(req, timeout=timeout) as r:
                    return json.loads(r.read() or b'{}')
            except urllib.error.HTTPError as e:
                text = e.read().decode(errors='replace')[:600]
                if e.code == 429 and time.time() - t0 < busy_wait:
                    time.sleep(pause)
                    pause = min(60, pause * 1.5)
                    continue
                raise RuntimeError(f'{method} {path}: HTTP {e.code} {text}') from None

    def wait(self, job_id: str, every=5, limit=1500) -> dict:
        t = time.time()
        while time.time() - t < limit:
            j = self.call('GET', f'/background-jobs/{job_id}')
            if j.get('status') == 'completed':
                return j
            if j.get('status') in ('failed', 'error'):
                raise RuntimeError(f'job {job_id} {j.get("status")}: {str(j.get("last_response"))[:400]}')
            time.sleep(every)
        raise RuntimeError(f'job {job_id} still running after {limit}s')

    def balance(self) -> float:
        return float(self.call('GET', '/balance', timeout=20).get('subscription', {}).get('generations', 0))

    def fetch(self, url: str) -> bytes:
        # the file host refuses urllib's default User-Agent
        with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'ccp-art/1.0'}), timeout=90) as r:
            return r.read()


def b64png(data: str) -> bytes:
    return base64.b64decode(data.split(',')[-1])
