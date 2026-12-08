"""Pack the raw PixelLab downloads into the files the site serves: client/public/art/ + manifest.json."""
import json, pathlib, shutil, statistics
from PIL import Image
import catalog as C

HERE = pathlib.Path(__file__).parent
RAW = HERE / '.cache' / 'raw'
OUT = HERE.parent.parent / 'client' / 'public' / 'art'
DIRS8 = ['south', 'south-east', 'east', 'north-east', 'north', 'north-west', 'west', 'south-west']
CELL = 96
ORIGIN = (CELL - C.CHAR_SIZE) // 2


def trim(src, dst):
    im = Image.open(src).convert('RGBA')
    bb = im.getbbox()
    if bb:
        im = im.crop(bb)
    im.save(dst, optimize=True)
    return im.size


def pack_char(cid):
    d = RAW / 'chars' / cid
    rots = {k: Image.open(d / f'rot-{k}.png').convert('RGBA') for k in DIRS8 if (d / f'rot-{k}.png').exists()}
    if len(rots) < 8:
        return None
    walk = {}
    for wd in C.WALK_DIRECTIONS:
        fr = sorted(d.glob(f'walk-{wd}-*.png'), key=lambda p: int(p.stem.split('-')[-1]))
        walk[wd] = [Image.open(p).convert('RGBA') for p in fr]
    nframes = min((len(v) for v in walk.values() if v), default=0)
    sheet = Image.new('RGBA', (CELL * max(8, nframes), CELL * (1 + len(C.WALK_DIRECTIONS))), (0, 0, 0, 0))
    for i, k in enumerate(DIRS8):
        sheet.alpha_composite(rots[k], (i * CELL + ORIGIN, ORIGIN))
    for row, wd in enumerate(C.WALK_DIRECTIONS, 1):
        if not walk[wd]:
            continue  # missing clip: the game shows the standing pose for this direction
        rb = rots[wd].getbbox()
        bbs = [f.getbbox() for f in walk[wd][:nframes] if f.getbbox()]
        # place the clip so its median feet line and centre match the standing rotation
        dx = round((rb[0] + rb[2]) / 2 - statistics.median((b[0] + b[2]) / 2 for b in bbs))
        dy = round(rb[3] - statistics.median(b[3] for b in bbs))
        for k, f in enumerate(walk[wd][:nframes]):
            tile = Image.new('RGBA', (CELL, CELL))
            px, py = ORIGIN + dx, ORIGIN + dy
            tile.paste(f, (px, py), f)
            sheet.alpha_composite(tile, (k * CELL, row * CELL))
    sheet.save(OUT / 'chars' / f'{cid}.png', optimize=True)
    sb = rots['south'].getbbox()
    return {'label': C.CHARACTER_LABELS.get(cid, cid), 'feet': ORIGIN + sb[3], 'top': ORIGIN + sb[1],
            'walk': [wd for wd in C.WALK_DIRECTIONS if walk[wd]],
            'frames': nframes}


def pack(made):
    for sub in ('chars', 'objects', 'tiles', 'icons', 'anims'):
        (OUT / sub).mkdir(parents=True, exist_ok=True)
    man = {'cell': CELL, 'dirs': DIRS8, 'walkRows': {d: i + 1 for i, d in enumerate(C.WALK_DIRECTIONS)},
           'chars': {}, 'objects': {}, 'tiles': [], 'icons': {}, 'anims': {}}
    for cid in C.CHARACTERS:
        if (RAW / 'chars' / cid).exists():
            info = pack_char(cid)
            if info:
                man['chars'][cid] = info
    for name in C.OBJECTS:
        p = RAW / 'objects' / f'{name}.png'
        if p.exists():
            man['objects'][name] = trim(p, OUT / 'objects' / f'{name}.png')
    for p in sorted((RAW / 'tiles').glob('*.png')) if (RAW / 'tiles').exists() else []:
        shutil.copy(p, OUT / 'tiles' / p.name)
        man['tiles'].append(p.stem)
    for name in C.ICONS:
        p = RAW / 'icons' / f'{name}.png'
        if p.exists():
            man['icons'][name] = trim(p, OUT / 'icons' / f'{name}.png')
    for name in C.OBJECT_ANIMS:
        fr = sorted((p for p in (RAW / 'anims').glob(f'{name}-*.png') if p.stem[len(name) + 1:].isdigit()),
                    key=lambda p: int(p.stem.split('-')[-1])) if (RAW / 'anims').exists() else []
        if fr:
            ims = [Image.open(p).convert('RGBA') for p in fr]
            w, h = ims[0].size
            strip = Image.new('RGBA', (w * len(ims), h))
            for k, im in enumerate(ims):
                strip.alpha_composite(im, (k * w, 0))
            strip.save(OUT / 'anims' / f'{name}.png', optimize=True)
            man['anims'][name] = {'w': w, 'h': h, 'frames': len(ims)}
    (OUT / 'manifest.json').write_text(json.dumps(man, indent=1))
    print(f'packed {len(man["chars"])} characters, {len(man["objects"])} objects, {len(man["tiles"])} tiles, '
          f'{len(man["icons"])} icons, {len(man["anims"])} animations -> {OUT}')
