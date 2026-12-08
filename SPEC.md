# Spec-Driven Development (SDD): Chaotic Christmas Organizer

**Version:** 1.1 (revised from the 1.0 draft to match the implementation)
**Status:** Implemented, Phases 1–4. Running locally; deployment pending.
**Target Platform:** Web application (desktop and mobile responsive)

> **What changed from 1.0:** v1.0 left the stack open (React/Vue, Phaser/Pixi, Supabase/PartyKit, Postgres). v1.1 picks one stack and fills the gaps 1.0 left open:
> - the missing 2–5 day panic stage
> - what an offline avatar looks like before the 8-hour mark
> - who the admin is
> - how dish status is set
> - per-user limits
> - a privacy matrix
> - the real-time protocol
>
> Section 9 lists every decision.

---

## 1. Executive Summary

The **Chaotic Christmas Organizer** is a real-time, multiplayer 2D web app that hides a practical holiday planner inside a lively virtual Christmas house. Guests:
- customize avatars
- walk around a shared floor plan
- chat through speech balloons
- use physical hotspots to manage the holiday menu, the grocery list and the Secret Santa exchange

All of this happens while playful chaos goes on around them: a persistent **Grinch Mode**, a cursor-stealing **elf**, and an escalating **Panic Meter**.

### Core Design Principles
1. **Utility first, chaos second.** The meal planner, grocery checklist and gift exchange must stay reliable, legible and easy to use, even in Grinch mode. Every chaos feature has a way out: the elf can be shooed and disabled, motion can be reduced, sound is off by default, and Grinch mode stays high-contrast.
2. **Spatial navigation.** Features open by walking up to or clicking physical objects in the house. A quick-jump menu ("Go to…") exists for phones and for people in a hurry.
3. **Persistent shared world.** Tree ornaments, wall drawings, stockings, Grinch Mode and sleeping avatars persist across sessions and sync in real time.

---

## 2. System Architecture & Stack (decided)

| Layer | Choice | Why |
| :--- | :--- | :--- |
| Frontend | **React 19 + Vite**, plain CSS with custom properties | Modals and forms are React. CSS variables make the Grinch theme a single class switch on `<body>`. |
| 2D house | **Hand-written Canvas 2D** (no game engine) | Every sprite is drawn in code, so there are no asset files. The static background is cached offscreen, which easily reaches 60 FPS. |
| Real-time | **Socket.io 4** | Built-in reconnects, acks and volatile messages for positions. |
| Backend | **Node.js 22.13+ / Express 5**, one process | One process serves the API, the websocket and the built client. |
| Database | **SQLite through the built-in `node:sqlite`** (WAL mode) | Family scale (around 5–40 guests) needs no database server or native build. One file, easy to back up. |
| Auth | **Invite code + display name + 4–8 digit PIN** | No email needed. A PIN logs you in on another device. |

**Scaling note:** this is deliberately a single-instance design. The server keeps presence and positions in memory, so running more than one instance would need a Socket.io adapter (for example Redis) and Postgres. Nothing here needs that.

### Repository layout
```
shared/      constants.js (enums, limits, panic stages), world.js (floor plan, collisions, hotspots)
server/      index.js (HTTP + socket wiring), auth.js, db.js (schema), house.js (domain logic + privacy), santa.js
client/      Vite root: src/net.js (socket + store), src/house/* (canvas renderer, sprites, pathfinding), src/ui/* (modals, HUD, chat, elf)
test/        node:test suites for the draw algorithm and privacy rules
```

---

## 3. Data Model (SQLite)

### 3.1 `users`
| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | TEXT (UUID) | PK |
| `display_name` | TEXT | 1–24 chars |
| `name_key` | TEXT UNIQUE | lower-cased name, used for login |
| `pin_hash` | TEXT | scrypt with a per-user salt |
| `is_admin` | INTEGER | The first user to register becomes the host. Hosts can promote co-hosts. |
| `avatar_config` | JSON | `{ char }`: one of the 16 roster characters (`CHARACTERS` in `shared/constants.js`). Older saves of the form `{ base, sweater, hat, prop }` map to the closest character. NULL until the first customization, which forces the avatar creator open. |
| `pos_x`, `pos_y` | REAL | Last known position. Saved every 10 s and on disconnect. |
| `last_seen` | INTEGER (epoch ms) | Updated on connect, disconnect and the 10 s persistence tick |
| `sleep_doodles` | JSON array | e.g. `["sharpie-mustache"]`. Cleared on the next login, which shows a wake-up alert. |

`is_online` is **not stored**. The server derives it from live socket connections (a user can have several tabs open).

Supporting table: `sessions(token, user_id, created_at)` holds opaque 256-bit tokens.

### 3.2 `dishes` & `ingredients`
- **`dishes`:** `id`, `name`, `category` (`APPETIZER|MAIN|SIDE|DESSERT|DRINK`), `cook_user_id?`, `created_by`, `created_at`
- **`ingredients`:** `id`, `dish_id` (cascade), `name`, `quantity` (free text, e.g. "2 kg"), `aisle` (`PRODUCE|MEAT|DAIRY|PANTRY|DRINKS|OTHER`), `is_bought`, `claimed_by_user_id?`

**Dish `status` is derived, not stored:**
- `NEEDS_COOK`: there is no cook
- `INGREDIENTS_NEEDED`: there is a cook, and at least one ingredient is not bought
- `READY`: there is a cook and everything is bought (shown as "Ready to cook")

### 3.3 Gift exchange
- **`santa_assignments`:** `id`, `giver_user_id` UNIQUE, `receiver_user_id`, `is_purchased`
- **`wishlist_items`:** `id`, `user_id`, `title`, `url?` (http/https only), `notes`, `claimed_by_user_id?`, `is_purchased`
- **Settings (key/value JSON):** `budget_cap`, `exclusions` (`[[userA, userB], …]`, symmetric), `is_drawn`

### 3.4 House objects
- **`tree_ornaments`:** `id`, `user_id`, `type`, `pos_x`/`pos_y` (0–1 relative to the tree box), `label`, `is_topper`. A partial unique index guarantees **at most one topper**.
- **`stockings`:** `id`, `user_id` UNIQUE, `slot_index` UNIQUE, `pattern`, `primary_color`, `secondary_color`, `cuff_name`
- **`stocking_items`:** `id`, `stocking_id`, `sender_user_id`, `type` (`NOTE|TRINKET|COAL`), `trinket?`, `message`, `created_at`
- **`canvas_strokes`:** `id`, `user_id`, `path_data` (JSON points in 900×390 wall coordinates), `color`, `brush_size`, `stamp_type?`, `created_at`
- **`chat_messages`:** `id`, `user_id?`, `kind` (`user|system`), `text`, `created_at`. The newest 500 are kept; the last 100 are sent on connect.
- **Global settings (key/value):** `grinch_mode_active`, `grinch_toggled_by`, `grinch_last_toggled_at`, `event_datetime` (defaults to Dec 24, 19:00 server time), `house_name`

---

## 4. Functional Specifications

### 4.1 House, Avatars & Chat
- **Floor plan:** a 1800×1100 world in 3/4 top-down view:
  - **Living room:** tree, fireplace and mantle, drawing wall, Panic Meter, sofa
  - **Kitchen:** island hotspot
  - **Hallway:** spawn point and front door
  - **Utility closet:** the hidden fuse box

  The north wall shows a tall "wall face" where the frame, the mantle and the windows hang.
- **Avatar customization:** forced on first login, and editable any time from 👤. Players pick one of 16 pixel-art characters (Santa, elf, snowman, grandma, and so on), each with 8 facing directions and a walk cycle. Mix-and-match layers were dropped because every extra layer costs about 6 PixelLab generations per character.
  - Base: 3 human skin tones, snowman, reindeer, penguin
  - 6 ugly sweaters, 7 hats, 7 props
  - Live animated preview
- **Movement:**
  - WASD or arrow keys, with wall and furniture collision
  - Click-to-walk using grid A* (20 px cells) plus line-of-sight smoothing
  - Clicking a hotspot from far away walks there and then opens it
  - `E`, `Enter` or `Space` opens the nearest hotspot
- **Networking:** positions are sent at most **15 Hz** and only when they change. The server batches them into one `positions` broadcast per tick (volatile). Remote avatars are interpolated.
- **Speech balloons:** the chat bar (`T` or `/` to focus) shows a comic bubble for **6 s** and adds the message to a collapsible chat log (closed by default, with an unread badge). Max 240 chars, rate-limited to one message every 400 ms per user.
- **8-hour floor sleep:**
  - A user who is **offline for less than 8 h is not drawn** (they went home). At **8 h or more offline** they appear tipped over at their last position, with closed eyes and floating Zzz.
  - The threshold is configurable with the `SLEEP_HOURS` env var.
  - Sleepers never block movement (they aren't solid) or hotspots.
  - Tooltip: `"[Name] — Passed out for X hours"`.
  - Clicking a sleeper offers **Poke** (everyone sees a `*SNORT*` bubble), **Sharpie mustache** or **Sharpie unibrow**. Doodles render on the face, persist, and are cleared at the next login, which shows a "Good morning, sunshine" alert and a system chat message.

### 4.2 Kitchen Hotspot
- **Dishes tab:**
  - Add a dish (optionally "I'll cook it")
  - Claim or unclaim yourself as the cook (you can't take another cook's dish)
  - Expand a dish to add or remove ingredients with quantity and aisle
  - Delete: the creator, the cook or a host
- **Shopping list tab:**
  - All ingredients grouped by aisle, each showing its dish
  - Filters: *Everything / Unclaimed / My list*, plus *Hide bought*
  - Progress bar
  - "I'll buy it" to claim; a checkbox to mark bought (marking bought also claims it if unclaimed)
- **Acceptance:** adding an ingredient updates every connected client's shopping list within one state push (debounced 30 ms).

### 4.3 Christmas Tree Hotspot (two tabs)
1. **Gift exchange:**
   - **Your match card:** "You're getting a gift for X", the budget cap, and an "I bought their gift" toggle
   - **Your wishlist:** maximum **5** items, with a nudge to add at least **3**; each has a title, optional link and notes; edit or delete
   - **Everyone's wishlists:** claim or release items anonymously, and mark claimed items bought; your match is highlighted
   - **Host box:**
     - Budget cap
     - Exclusion pairs
     - **Draw / Redraw / Cancel draw:** needs at least 3 people; fails cleanly when the exclusions make a draw impossible
   - Everyone registered at draw time takes part. People who join later see "ask the host to redraw".
2. **Decorate:**
   - Drag and drop with pointer events (works on touch) from a classic palette (3 baubles, candy cane, string light, bell, star) and a chaotic one (pizza, disco ball, rubber chicken, Christmas pickle, **mini-me** drawn from your own avatar)
   - Drops must land on the foliage
   - Optional note per ornament
   - Drag your own ornaments to move them; select one to edit its note or remove it
   - Maximum **12 ornaments per person**
   - **Hover** shows the type, the creator and the note
   - **Topper:** a single slot (star, angel, rubber chicken, pizza, disco ball, mini-me). Taking it posts a system chat message: *"X knocked Y's topper off the tree…"*
   - **Gift pile:** every Secret Santa gift or wishlist item marked bought adds a wrapped present under the house tree, with a pop animation, up to 48 drawn.

### 4.4 Living Room Wall (collaborative canvas)
- **Tools:** a 10-color palette, brush size 2–40, and 8 emoji stamps. Strokes stream live in 50 ms chunks and are saved when the stroke ends.
- **No global clear:** nothing in the UI or API removes strokes. You paint over.
- **Live house preview:** the same cached texture is drawn into the frame on the living room wall.

### 4.5 Fireplace Mantle (stockings)
- **Hooks:** `max(10, users + 2)`. Each user hangs one stocking: hook, pattern (plain, stripes, dots, snowflakes, zigzag), two colors, and a cuff name of up to 14 chars. It can be restyled or moved later.
- **Stuffing:** click someone else's stocking to drop in a 💌 note, a 🧸 trinket (8 options, optional message) or 🪨 coal (optional message). It's anonymous; maximum 5 items per sender per stocking; you can't stuff your own.
- **Privacy seal:** until `event_datetime` everyone sees only an item-count badge and coal smoke. After it, **only the owner** sees the contents, and never who sent them.

---

## 5. Chaotic UX & Global Events

### 5.1 Persistent Grinch Mode
- **Trigger:** the fuse box in the hallway utility closet. The **server checks** that the toggler is standing within reach of it (quick-jump teleports there, but the user must still flip it).
- **Persistence:** stored globally and affects everyone until someone flips it back.
- **Cooldown & evidence:**
  - 15 s server-side cooldown
  - A house-wide alert (toast and system chat)
  - The culprit gets a private "your footprints are glowing" warning
  - **Glowing green footprints** follow the culprit for 15 s, each fading over 15 s
- **Overrides** (all text keeps high contrast):
  - **UI theme:** charcoal `#1c1f1c` with toxic lime `#39FF14` accents and **Comic Sans MS**, falling back to the bundled **Comic Neue** on systems without it
  - **Avatars:** every character is tinted Grinch-green; sleepers snore green Zzz
  - **Environment:**
    - Green fire and string lights
    - **Stockings hang upside down**
    - The **tree becomes a bare twig with the ornaments piled on the floor**
    - The wall palette is **locked to greens and black**: the client swaps the palette, the server remaps any other color, and existing art is untouched
  - Decorating still works in Grinch mode inside a dashed outline, so the planner never breaks.

### 5.2 The Elf Cursor
- **Trigger:** after a random **3–5 minutes of active use** (tab visible and mouse moved in the last 30 s). Never while typing in a field, never on touch devices.
- **Behavior:** the elf dashes in from a screen edge and latches on. The real cursor is hidden and a **fake cursor** is drawn, offset away from nearby primary buttons (`[data-primary]`, `.btn.primary`) with some wobble. **Clicks land where the fake cursor is**, so it is chaotic but still usable.
- **Dismissal:**
  - Shake the mouse (5 direction changes within 0.9 s)
  - Double-click
  - Press `Escape`
  - It also leaves by itself after 25 s
- **Accessibility:** Settings → "Mischievous elf" turns it off. `?elf=N` in the URL makes it appear after N seconds, for testing.

### 5.3 The Panic Meter
- **Display:** a gauge on the living room wall plus a HUD countdown chip pinned at the top.
- **Stages** (v1.0 left 48 h–5 days undefined; v1.1 covers the whole range):

| Stage | Time left | Effects |
| :--- | :--- | :--- |
| `cozy` | ≥ 14 days | Gentle snow, slow lights, soft crackle |
| `festive` | 7–14 days | More snow, faster lights |
| `hectic` | 2–7 days | Heavy snow with wind, fast lights, louder crackle, the HUD chip twitches |
| `panic` | < 48 h | **Pulsing red ambient light**, **blizzard**, frantic lights, the needle trembles, **sleigh bells when you move** (if sound is on) |
| `arrived` | ≤ 0 | "It's Christmas! 🎉", stockings unseal |

- **Sound:** synthesized with WebAudio (no audio files), **off by default**, toggled in Settings. "Reduce motion" calms the snow, the lights and the red pulse.

---

## 6. Privacy & Security Rules (enforced server-side in `snapshotFor()`)

Every client receives its **own personalized snapshot**. Private fields never leave the server.

| Data | Owner sees | Others see |
| :--- | :--- | :--- |
| Wishlist item claim / purchase | **Nothing:** `claimed_by_user_id` and `is_purchased` are stripped | `claimed` (bool), `claimedByMe` (bool), `purchased` (bool). Never *who* claimed. |
| Secret Santa | Only their own **receiver** (`mySanta`). Never their giver. | Nothing. Even hosts can't see the assignments. |
| Stocking items | Before the event: count and hasCoal. After: contents, with no sender. | Count and hasCoal only. Never the contents or the senders. |
| Ingredient claims | Visible to everyone (coordination matters more than secrecy). | Same |

Other rules:
- PINs are hashed with scrypt; tokens are random and opaque.
- Failed logins and registrations are rate-limited (10 per 10 min per IP).
- Every action is validated server-side: enums, lengths, ownership, host role, colors and coordinates.
- Wishlist links must be `http(s)` and open with `rel="noopener noreferrer nofollow"`.
- User text is rendered as text, never as HTML.
- Socket payloads are capped at 256 KB; a stroke is capped at 5000 points.

---

## 7. Non-Functional Requirements

- **Performance:**
  - The static house is pre-rendered once
  - Per frame, only dynamic layers are drawn (lights, snow, fire, stockings, tree, avatars)
  - Positions are throttled to 15 Hz; state pushes are debounced (30 ms)
  - Strokes stream in 50 ms chunks
- **Mobile:**
  - On-screen D-pad (coarse pointer or width ≤ 700 px), plus tap-to-walk
  - Quick-jump "🧭" menu for the 5 hotspots: it teleports you and opens the modal
  - Modals become bottom sheets, and the shopping list has large checkboxes for use in the store
- **Resilience:** Socket.io reconnects automatically, and a fresh snapshot arrives on every (re)connect. An expired or invalid token sends you back to login.

---

## 8. Phased Roadmap & Status

1. **Phase 1, the practical core:** ✅ auth, schema, Kitchen (dishes and grocery list), Gift exchange (Secret Santa and wishlists)
2. **Phase 2, the house and presence:** ✅ floor plan, avatar creator, websocket movement, speech balloons, 8-hour sleep
3. **Phase 3, social and creative zones:** ✅ tree decorating, live drawing wall, stockings
4. **Phase 4, the chaos layer:** ✅ Grinch mode, the elf cursor, the Panic Meter
5. **Phase 5, deployment:** ⏳ see README → *Deploying*

---

## 9. Decisions Log (gaps and changes vs. v1.0)

1. **SQLite instead of Postgres:** one family per instance. The schema maps 1:1 to Postgres if multi-instance is ever needed.
2. **Hosts:** the first registered user is the host. Hosts can promote others (Settings → Co-hosts) and set the house name and event date.
3. **Offline for less than 8 h means not drawn.** Only 8 h or more shows a sleeper.
4. **Dish status is derived** (see 4.2) instead of being set by hand, so it can't drift.
5. **`WishlistItems` gained `is_purchased`,** which the gift pile and the "bought" state need. It is hidden from the owner like `claimed_by_user_id`.
6. **`Stockings` gained `cuff_name`; `StockingItems` gained `trinket`.**
7. **Limits:** wishlist 5 (3 recommended), 12 ornaments per user, 5 stocking items per sender per stocking, 240-char chat.
8. **Fuse box proximity is checked server-side,** so "physically walking up" can't be bypassed by calling the API.
9. **Grinch canvas lock is enforced server-side too,** by remapping non-green colors during Grinch mode.
10. **The elf hijacks clicks** (redirecting them to the fake cursor) instead of moving the OS cursor, which browsers can't do.
11. **Quick-jump teleports** on every device, not only mobile. It's the "utility first" escape hatch.
12. **No email or magic links:** invite code + PIN is enough friction for family use and needs no mail setup.
13. **Pixel art generated offline with PixelLab.** The art ships as static PNGs (`client/public/art/`), so the site has no runtime dependency on PixelLab. Avatars are a curated 16-character roster, not layered parts. Facing has 8 directions; the walk cycles cover south, east and north, and west mirrors east.
14. **Stats dashboard (📊).** `socket.emit('stats', {tzOffset})` returns aggregates computed by `server/stats.js`. Days and hours use the viewer's time zone. Privacy:
    - Secret Santa appears only as counts.
    - Wish claims are counted over other people's lists only.
    - The stocking trinket mix appears only after `event_datetime`.
    - Breaker flips are never attributed.

    To support it, the server keeps an append-only `events` table (grinch on/off, pokes, doodles, topper changes, wake-ups, quick-jumps, the draw) and a `counters` table (metres walked per person, accumulated from movement while ignoring teleport-sized jumps).

---

## 10. Known Limitations / Future Work

- Single server instance (see section 2).
- Drawing strokes grow without limit. If the wall ever gets heavy, flatten old strokes into a PNG layer.
- No account deletion or PIN reset in the UI yet. A host can reset a PIN directly in the DB.
- Stocking unsealing happens on the next state push after `event_datetime` (any activity triggers one) or on reload.
- The wall preview in the house is drawn at the frame's size; very fine detail is only visible in the modal.
