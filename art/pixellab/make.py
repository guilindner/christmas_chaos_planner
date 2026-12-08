"""Generate every asset in catalog.py with PixelLab, then pack them into client/public/art/.

    art/.venv/bin/python -I art/pixellab/make.py            # show what is missing and its estimated cost
    art/.venv/bin/python -I art/pixellab/make.py --yes      # generate what is missing (cached in .cache/made.json)
    art/.venv/bin/python -I art/pixellab/make.py --yes --force tree,santa   # redo some ids
    art/.venv/bin/python -I art/pixellab/make.py --pack     # only rebuild client/public/art from the cache
"""
import argparse, concurrent.futures as cf, json, pathlib, sys, threading, time, traceback
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from client import Client, b64png
import catalog as C

HERE = pathlib.Path(__file__).parent
CACHE = HERE / '.cache'
RAW = CACHE / 'raw'
MADE = CACHE / 'made.json'
RAW.mkdir(parents=True, exist_ok=True)
lock = threading.Lock()
made = json.loads(MADE.read_text()) if MADE.exists() else {}
c = Client()
DIRS8 = ['south', 'south-east', 'east', 'north-east', 'north', 'north-west', 'west', 'south-west']


def save():
    with lock:
        MADE.write_text(json.dumps(made, indent=1))


def mark(key, **kw):
    with lock:
        made.setdefault(key, {}).update(kw)
    save()


def find_images(obj):
    out = []
    def walk(v):
        if isinstance(v, dict):
            if isinstance(v.get('base64'), str) and len(v['base64']) > 100:
                out.append(('b64', v['base64']))
            for w in v.values():
                walk(w)
        elif isinstance(v, list):
            for w in v:
                walk(w)
        elif isinstance(v, str) and v.startswith('http') and '.png' in v:
            out.append(('url', v))
    walk(obj)
    return out


def write_img(src, path):
    kind, v = src
    path.write_bytes(b64png(v) if kind == 'b64' else c.fetch(v))


# ------------------------------------------------------------------ generators
def make_character(cid, desc):
    key = f'char:{cid}'
    m = made.get(key, {})
    d = RAW / 'chars' / cid
    d.mkdir(parents=True, exist_ok=True)
    if not m.get('character_id'):
        r = c.call('POST', '/create-character-v3', {
            'description': desc, 'image_size': {'width': C.CHAR_SIZE, 'height': C.CHAR_SIZE}, 'view': 'low top-down',
            'outline': 'single color black outline', 'detail': 'high detail', 'name': f'ccp-{cid}'})
        c.wait(r['background_job_id'])
        mark(key, character_id=r['character_id'])
        m = made[key]
    if not m.get('walk'):
        r = c.call('POST', '/characters/animations', {
            'character_id': m['character_id'], 'template_action': 'walking', 'mode': 'v3',
            'directions': C.WALK_DIRECTIONS, 'animation_name': 'walk'})
        for j in r.get('background_job_ids', []):
            c.wait(j)
        mark(key, walk=r['animation_group_id'])
    info = c.call('GET', f'/characters/{m["character_id"]}')
    for attempt in range(2):
        anim = next(a for a in info['animations'] if a['animation_group_id'] == made[key]['walk'])
        missing = [d for d in C.WALK_DIRECTIONS if d not in {x['direction'] for x in anim['directions'] if x['frames']}]
        if not missing:
            break
        # a direction job can finish without frames; add it again to the same animation
        r = c.call('POST', '/characters/animations', {
            'character_id': m['character_id'], 'animation_group_id': made[key]['walk'], 'template_action': 'walking',
            'mode': 'v3', 'directions': missing})
        for j in r.get('background_job_ids', []):
            try:
                c.wait(j)
            except RuntimeError as e:
                print(f'  {cid}: {e}')
        info = c.call('GET', f'/characters/{m["character_id"]}')
    for dname, url in info['rotation_urls'].items():
        (d / f'rot-{dname}.png').write_bytes(c.fetch(url))
    anim = next(a for a in info['animations'] if a['animation_group_id'] == made[key]['walk'])
    for dd in anim['directions']:
        for k, url in enumerate(dd['frames']):
            (d / f'walk-{dd["direction"]}-{k}.png').write_bytes(c.fetch(url))
    mark(key, done=True)


def make_object(name, spec):
    desc, w, h, view = spec
    key = f'obj:{name}'
    r = c.call('POST', '/map-objects', {'description': desc, 'image_size': {'width': w, 'height': h}, 'view': view,
                                       'outline': 'single color outline', 'shading': 'medium shading', 'detail': 'high detail'})
    j = c.wait(r['background_job_id'])
    imgs = find_images(j)
    if not imgs:
        raise RuntimeError(f'{name}: no image in job result')
    (RAW / 'objects').mkdir(exist_ok=True)
    write_img(imgs[0], RAW / 'objects' / f'{name}.png')
    mark(key, object_id=r.get('object_id'), done=True)


def make_tileset(name, spec):
    lower, upper = spec
    key = f'tiles:{name}'
    r = c.call('POST', '/create-tileset', {'lower_description': lower, 'upper_description': upper,
                                           'tile_size': {'width': 32, 'height': 32}, 'mode': 'standard', 'transition_size': 0})
    c.wait(r['background_job_id'])
    g = c.call('GET', f'/tilesets/{r["tileset_id"]}')
    (RAW / 'tiles').mkdir(exist_ok=True)
    for t in g['tileset']['tiles']:
        cs = set(t['corners'].values())
        if len(cs) == 1:
            (RAW / 'tiles' / f'{name}-{cs.pop()}.png').write_bytes(b64png(t['image']['base64']))
    mark(key, tileset_id=r['tileset_id'], done=True)


def make_icon(name, desc):
    key = f'icon:{name}'
    r = c.call('POST', '/create-image-pixen', {'description': desc + ', christmas tree ornament, game item icon',
                                               'image_size': {'width': C.ICON_SIZE, 'height': C.ICON_SIZE},
                                               'no_background': True, 'view': 'side'})
    if 'background_job_id' in r and 'image' not in r:
        r = c.wait(r['background_job_id'])
    imgs = find_images(r)
    (RAW / 'icons').mkdir(exist_ok=True)
    write_img(imgs[0], RAW / 'icons' / f'{name}.png')
    mark(key, done=True)


def make_anim(name, spec):
    """Try to animate a map object through the objects API. If PixelLab refuses, the renderer keeps procedural fire."""
    desc, frames = spec
    key = f'anim:{name}'
    oid = made.get(f'obj:{name}', {}).get('object_id')
    if not oid:
        raise RuntimeError(f'{name}: object not generated yet')
    r = c.call('POST', f'/objects/{oid}/animations', {'animation_description': desc, 'frame_count': frames, 'mode': 'v3'})
    for j in r.get('background_job_ids', []) or [r.get('background_job_id')]:
        if j:
            c.wait(j)
    urls = []
    for _ in range(120):  # the job can report done a little before the frames are listed
        o = c.call('GET', f'/objects/{oid}')
        anims = o.get('animations') or []
        if anims and anims[-1]['directions'] and anims[-1]['directions'][0].get('storage_urls', {}).get('frames'):
            urls = anims[-1]['directions'][0]['storage_urls']['frames']
            break
        time.sleep(5)
    (RAW / 'anims').mkdir(exist_ok=True)
    for k, u in enumerate(urls):
        (RAW / 'anims' / f'{name}-{k}.png').write_bytes(c.fetch(u))
    mark(key, frames=len(urls), done=True)


JOBS = ([('char', k, v, make_character, 7) for k, v in C.CHARACTERS.items()] +
        [('obj', k, v, make_object, 1) for k, v in C.OBJECTS.items()] +
        [('tiles', k, v, make_tileset, 1) for k, v in C.TILESETS.items()] +
        [('icon', k, v, make_icon, 1) for k, v in C.ICONS.items()] +
        [('anim', k, v, make_anim, 1) for k, v in C.OBJECT_ANIMS.items()])


def run(force):
    for name in args.recheck.split(','):
        if name:
            made.get(f'char:{name}', {}).pop('done', None)
    todo = [j for j in JOBS if j[1] in force or not made.get(f'{j[0]}:{j[1]}', {}).get('done')]
    if force:
        for kind, name, *_ in todo:
            if name in force and kind != 'char':
                made.pop(f'{kind}:{name}', None)
    print(f'{len(todo)} assets to make, about {sum(j[4] for j in todo)} generations; balance {c.balance():.0f}')
    if not args.yes:
        for j in todo:
            print(f'  {j[0]:6} {j[1]}')
        print('Re-run with --yes to spend.')
        return
    first = [j for j in todo if j[0] != 'anim']
    later = [j for j in todo if j[0] == 'anim']
    for batch, workers in ((first, 6), (later, 2)):
        with cf.ThreadPoolExecutor(workers) as ex:
            futs = {ex.submit(fn, name, spec): (kind, name) for kind, name, spec, fn, _ in batch}
            for f in cf.as_completed(futs):
                kind, name = futs[f]
                try:
                    f.result()
                    print(f'  ok   {kind}:{name}', flush=True)
                except Exception as e:
                    print(f'  FAIL {kind}:{name}: {e}', flush=True)
    print(f'balance {c.balance():.0f}')


ap = argparse.ArgumentParser()
ap.add_argument('--yes', action='store_true')
ap.add_argument('--force', default='')
ap.add_argument('--pack', action='store_true')
ap.add_argument('--recheck', default='', help='characters to re-download and fill missing walk directions')
args = ap.parse_args()
if not args.pack:
    run(set(filter(None, args.force.split(','))))
import pack
pack.pack(made)
