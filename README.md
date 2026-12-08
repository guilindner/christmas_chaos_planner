# 🎄 Chaotic Christmas Organizer

A real-time multiplayer 2D Christmas house that is secretly a practical holiday planner:
- meal planning and a grocery list in the **kitchen**
- Secret Santa and wishlists at the **tree**
- a shared **drawing wall**
- **stockings** on the mantle

On top of that comes the chaos: a **Grinch Mode** fuse box, a cursor-stealing **elf**, and a **Panic Meter** that escalates as the big day gets closer.

The full product spec (data model, privacy rules, decisions) is in **[SPEC.md](SPEC.md)**.

## Requirements

- Node.js **22.13+**. It uses the built-in `node:sqlite`, so there's no native build and no database server.
- npm

## Run locally

```bash
npm install
npm run dev
```

- Open **http://localhost:5173**. Vite serves the client and proxies `/api` and `/socket.io` to the Node server on port 3001.
- Choose **First visit** and enter the invite code (default **`JINGLE`**), a name and a 4–8 digit PIN.
- **The first person to register becomes the host.** Hosts can draw Secret Santa names, set the event date and promote co-hosts.
- To test with several people on one machine, use another browser profile or a private window. Phones on the same Wi-Fi can open `http://<your-LAN-IP>:5173`.
- Data lives in `data/house.db` (SQLite, ignored by git). Delete the file to start over.

### Production mode locally

```bash
npm run build      # builds the client into dist/
npm start          # one process on :3001 serves the app, the API and websockets
```

### Tests

```bash
npm test
```

The tests cover the Secret Santa draw (no self-matches, exclusions, impossible draws) and the server-side privacy rules:
- wishlist owners never see claims
- nobody sees their own giver
- stockings stay sealed and anonymous

They also cover the fuse-box proximity check and cooldown, derived dish status, the single topper slot, and sleeper doodles.

## Configuration (environment variables)

| Variable | Default | Meaning |
| :--- | :--- | :--- |
| `PORT` | `3001` | HTTP + websocket port |
| `HOST` | `0.0.0.0` | Bind address |
| `INVITE_CODE` | `JINGLE` | Code needed to register (case-insensitive). **Change it for a real deployment.** |
| `DB_FILE` | `data/house.db` | SQLite file path |
| `SLEEP_HOURS` | `8` | Hours offline before an avatar "passes out" on the floor |

Share an invite link like `https://your-host/?invite=JINGLE` to prefill the code.

## How to play

| Action | Desktop | Phone |
| :--- | :--- | :--- |
| Walk | WASD / arrow keys, or click the floor | D-pad, or tap the floor |
| Use an object | Walk close and press **E** (or just click it) | Tap it, or use the yellow button |
| Jump to a place | 🧭 **Go to…** | 🧭 |
| Chat | Press **T**, type, Enter | Chat bar |

**Hotspots:**
- 🍗 **Kitchen island:** dishes and the shopping list
- 🎄 **Tree:** gift exchange and decorating
- 🎨 **Drawing wall**
- 🧦 **Fireplace mantle**
- 🕹️ **Arcade cabinet:** **Elf Lemmings** mini-game with 6 Christmas levels and shared house records
- ⚡ **Fuse box:** in the hallway utility closet. Flipping it toggles Grinch Mode for everyone, permanently, until someone flips it back.

**📊 North Pole Stats** (HUD button): a live dashboard with ~100 numbers and charts. It covers:
- the countdown and an advent calendar
- who is home and where, costume census, metres walked
- menu progress, the shopping list by aisle, head chefs
- Secret Santa and wishlist progress
- the tree (classic vs chaotic, top decorators, topper steals), stockings, and the drawing wall (colours, stamps, "crayon trail")
- chat (emoji, "ho ho"s), a chaos report (breaker flips, sharpie mustaches)
- a 14-day activity chart and a weekday × hour heatmap

Every chart has a table view. The stats are aggregates computed on the server, and they never reveal Secret Santa pairs, claims on your own wishlist, or stocking contents before the big day.

**Chaos controls** (⚙️ Settings): turn off the elf, turn on sound (off by default), and reduce motion. To see the elf right away, add `?elf=5` to the URL.

## Pixel art

The characters, furniture, floor and wall tiles, and ornament icons are pixel art generated with [PixelLab](https://pixellab.ai). The finished PNGs plus a `manifest.json` live in `client/public/art/` and are committed, so running or deploying the site never calls PixelLab. If an image is missing, the renderer falls back to the older procedural Canvas drawings.

To add or redo art:

```bash
python3 -m venv art/.venv && art/.venv/bin/pip install pillow
# The key is read from $PIXELLAB_SECRET, ~/.config/ccp/pixellab.env or ~/.config/ifb/pixellab.env (PIXELLAB_SECRET=...)
art/.venv/bin/python -I art/pixellab/make.py                       # lists what is missing and the estimated cost
art/.venv/bin/python -I art/pixellab/make.py --yes                 # generates it (results cached in art/pixellab/.cache/)
art/.venv/bin/python -I art/pixellab/make.py --yes --force sofa    # regenerates specific ids
art/.venv/bin/python -I art/pixellab/make.py --pack                # repacks client/public/art from the cache only
```

Every prompt lives in `art/pixellab/catalog.py`. To add an avatar, add it to both `CHARACTERS` in that file and in `shared/constants.js`. A character costs about 7 generations (8 rotations plus a 3-direction walk cycle). Objects, tiles and icons cost 1 each.

## Project layout

```
shared/   constants + floor plan, used by both server and client
server/   Express + Socket.io, SQLite schema, domain logic (house.js), Secret Santa draw
client/   React UI (src/ui), canvas house renderer, sprites and pathfinding (src/house), pixel art (public/art)
art/      PixelLab generation pipeline (prompts, generator, packer)
test/     node:test suites
```

## Deploying

This is deliberately a **single Node process with a SQLite file**. Any small VM or container that keeps a persistent disk works:

1. `npm ci && npm run build`
2. Run `npm start` with `INVITE_CODE` set to something private and `DB_FILE` pointing at a persistent volume.
3. Put it behind HTTPS (Caddy, nginx or a platform proxy). The proxy must allow **WebSocket upgrades** on `/socket.io/`.
4. Back up the `.db` file (plus the `-wal` and `-shm` files if the server is running).

Serverless platforms that don't keep a disk or long-lived websockets (for example plain Vercel functions) are **not** a fit without swapping in Postgres and a hosted realtime service.
