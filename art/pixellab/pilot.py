"""Style pilot: a handful of cheap generations to judge the look before the full batch.
Saves everything to art/pixellab/.cache/pilot/ and prints the real cost of each step (balance before/after)."""
import json, pathlib, sys, time
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from client import Client, b64png

OUT = pathlib.Path(__file__).parent / '.cache' / 'pilot'
OUT.mkdir(parents=True, exist_ok=True)
c = Client()


def short(x, n=500):
    s = json.dumps(x)
    return s[:n] + ('…' if len(s) > n else '')


def save_images(obj, stem):
    """Find base64 images or URLs anywhere in a response and save them."""
    n = 0
    def walk(v, path):
        nonlocal n
        if isinstance(v, dict):
            if 'base64' in v and isinstance(v['base64'], str) and len(v['base64']) > 100:
                (OUT / f'{stem}-{n}.png').write_bytes(b64png(v['base64'])); n += 1
            for k, w in v.items():
                walk(w, f'{path}.{k}')
        elif isinstance(v, list):
            for i, w in enumerate(v):
                walk(w, f'{path}[{i}]')
        elif isinstance(v, str) and v.startswith('http') and ('.png' in v or 'storage' in v or 'b2' in v):
            try:
                (OUT / f'{stem}-{n}.png').write_bytes(c.fetch(v)); n += 1
            except Exception as e:
                print('  fetch failed', path, e)
    walk(obj, stem)
    return n


def step(name, fn):
    b0 = c.balance()
    t0 = time.time()
    try:
        r = fn()
    except Exception as e:
        print(f'[{name}] FAILED: {e}')
        return None
    time.sleep(3)
    b1 = c.balance()
    print(f'[{name}] cost {b0 - b1:.2f} gens, {time.time() - t0:.0f}s')
    return r


which = sys.argv[1:] or ['char', 'objects', 'tiles']

if 'objects' in which:
    for stem, desc, w, h in [
        ('tree', 'a tall decorated Christmas tree with red and gold baubles, string lights and a star, in a red pot', 96, 128),
        ('fireplace', 'a cozy red brick fireplace with a wooden mantle and a crackling fire, front view', 128, 112),
        ('sofa', 'a comfy dark green fabric sofa with red and white cushions, seen from the front', 128, 64),
    ]:
        def go(desc=desc, w=w, h=h):
            r = c.call('POST', '/map-objects', {'description': desc, 'image_size': {'width': w, 'height': h},
                                               'view': 'low top-down', 'outline': 'single color outline',
                                               'shading': 'medium shading', 'detail': 'high detail'})
            print('  submit:', short(r, 300))
            jid = r.get('background_job_id') or r.get('job_id')
            if jid:
                r = c.wait(jid)
            elif r.get('object_id'):
                for _ in range(120):
                    r = c.call('GET', f'/map-objects/{r["object_id"]}')
                    if r.get('status') in ('completed', 'failed'):
                        break
                    time.sleep(5)
            print('  saved', save_images(r, stem), 'images')
            return r
        step(stem, go)

if 'tiles' in which:
    def tiles():
        r = c.call('POST', '/create-tileset', {'lower_description': 'warm honey oak wooden floorboards, indoor floor',
                                               'upper_description': 'red woven christmas rug with a gold border',
                                               'tile_size': {'width': 32, 'height': 32}, 'mode': 'standard', 'transition_size': 0})
        print('  submit:', short(r, 300))
        tid = r.get('tileset_id') or r.get('id')
        jid = r.get('background_job_id')
        if jid:
            c.wait(jid)
        for _ in range(120):
            g = c.call('GET', f'/tilesets/{tid}')
            if g.get('status', 'completed') == 'completed' and g.get('tiles') or g.get('tileset'):
                break
            time.sleep(5)
        (OUT / 'tileset.json').write_text(json.dumps(g)[:2_000_000])
        print('  saved', save_images(g, 'tile'), 'images')
        return g
    step('tileset', tiles)

if 'char' in which:
    def char():
        r = c.call('POST', '/create-character-v3', {
            'description': 'cute chibi young woman with light skin and brown hair in a bun, wearing a red ugly christmas '
                           'sweater with a white reindeer pattern, blue jeans and brown boots',
            'image_size': {'width': 64, 'height': 64}, 'view': 'low top-down', 'outline': 'single color black outline',
            'detail': 'high detail', 'name': 'pilot-human-red'})
        print('  submit:', short(r, 300))
        c.wait(r['background_job_id'])
        (OUT / 'char.json').write_text(json.dumps(r))
        info = c.call('GET', f'/characters/{r["character_id"]}')
        (OUT / 'char-info.json').write_text(json.dumps(info))
        print('  saved', save_images(info, 'char'), 'images')
        return r
    rc = step('character', char)
    if rc:
        def walk():
            r = c.call('POST', '/characters/animations', {
                'character_id': rc['character_id'], 'template_action': 'walking', 'mode': 'v3',
                'directions': ['south', 'east', 'north'], 'animation_name': 'walk'})
            print('  submit:', short(r, 300))
            for j in r.get('background_job_ids', []):
                c.wait(j)
            info = c.call('GET', f'/characters/{rc["character_id"]}')
            (OUT / 'char-info.json').write_text(json.dumps(info))
            print('  saved', save_images(info.get('animations'), 'walk'), 'images')
            return r
        step('walk', walk)

print('balance now', c.balance())
