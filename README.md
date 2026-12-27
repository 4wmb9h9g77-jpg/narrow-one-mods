# Narrow One Mods by shellne

A collection of **client-side Tampermonkey userscripts** for [Narrow One](https://narrow.one/).

> **Fair-Play Guarantee:** Everything in this repository is visual, audio, camera, or HUD on **your own screen only**. Nothing reveals enemy positions, predicts arrow trajectories, assists aim, or gives unfair gameplay advantages. All mods share a single lightweight engine hook at runtime, so you can mix and match as many as you like.
>
> **Disclaimer & Tournament Policy:**
> - **Use at your own risk:** Third-party userscripts are not officially supported by Pelican Party Studios. Neither the author nor community moderators are responsible if your account is kicked or banned for using any script.
> - **No Official Tournaments:** For fairness, **do not use these mods in official tournaments or competitive events hosted by Pelican Party Studios or N1-Esports** unless explicitly permitted by the organizers.
> - Independent community project — not affiliated with Pelican Party Studios.

---

## Installation

1. Install the [Tampermonkey](https://www.tampermonkey.net/) browser extension (Chrome, Brave, Edge, Arc, or Firefox; on Chrome-based browsers make sure **Developer mode** / **Allow User Scripts** is enabled in extension settings).
2. Click any **Install** link in the catalog below (Tampermonkey will open the install prompt directly), or open a file in [`mods/`](mods/) and press **Raw**.
3. Open or reload [narrow.one](https://narrow.one/).

Every script works completely standalone and includes `@updateURL` / `@downloadURL` headers so Tampermonkey can automatically fetch future updates from this repository.

> **macOS Notes:**
> - `Alt` = **`Option (⌥)`**, `Ctrl` = **`Control (⌃)`** (not `Command ⌘`).
> - If `Option+U` triggers a macOS dead key (`¨`) on your keyboard layout, open **N1 Mod Studio** with **`Ctrl+Shift+U`** or the corner `MOD STUDIO` button.
> - On Japanese (JIS) Mac keyboards, keys like backtick `` ` `` or `\` can be remapped to any key you prefer using **N1 Mod Studio → Keybinds**.

> **Mobile Notes:**
> - Requires a mobile browser that supports userscripts (e.g., **Android**: Firefox / Edge / Kiwi + Tampermonkey; **iOS**: Safari + Userscripts / Stay).
> - **Mobile column legend:** **Yes** = works on touchscreens (automatic or tap buttons); **Partial** = core features work on mobile, but some panels/controls need a keyboard or mouse; **No** = requires keyboard/mouse hotkeys (desktop only).

---

## Mod Catalog

> **FPS Impact Legend:**
> - **Very Low** — CSS/DOM/event hooks or match-end-only; negligible (<1%) in-match impact.
> - **Low** — Lightweight HUD updates or `backdrop-filter` glass effects.
> - **Medium** — Custom 3D meshes, shaders, or particles active during gameplay.
> - **High** — Full-scene shader pack (reflections, soft shadows, dynamic lighting, bloom, AO).

### Visuals & UI

| Mod | Version | FPS Impact | Mobile | Description | Install / Source |
| :--- | :---: | :---: | :---: | :--- | :--- |
| **Sanctum Glass UI Overhaul** | `4.3.0` | `Low` | `Yes` | Frosted glass HUD with celestial gold accents, sculpted relic HP bar with damage trail, responsive compact mobile HUD scaling, and open astrolabe lobby styling. | [**Install**](https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/cyber-ui-overhaul-standalone-v1-0-5.user.js) · [Source](mods/cyber-ui-overhaul-standalone-v1-0-5.user.js) |
| **True Enhanced Scoreboard** | `27.4.0` | `Very Low` | `Yes` | Hold `Tab` (or tap the native mobile scoreboard button) for a side-by-side cyber scoreboard showing team scores, K/D, flags, ping bars, MVP, and automatic match-end results with winner banner. | [**Install**](https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/true-enhanced-scoreboard-v26-2-layout-fix.user.js) · [Source](mods/true-enhanced-scoreboard-v26-2-layout-fix.user.js) |
| **N1 Kill Feed** | `3.2.0` | `Very Low` | `Yes` | Compact kill feed with player avatars, bow/melee & headshot icons, kill distance, streak/flag/first-blood tags, assists, optional center kill/death banner (`Alt+K`, off by default), mobile-scaled layout, and join/leave alerts. | [**Install**](https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-kill-feed.user.js) · [Source](mods/n1-kill-feed.user.js) |
| **N1 Emotes Lite** | `1.0.1` | `Very Low` | `No` *(G + mouse; Touch Deck for key)* | Lightweight single-ring emote wheel (hold `G` for 10 normal emotes: `BACKFLIP`, `SPIN`, `HYPE`, `GLITCH`, `ASCEND`, `GG`, `WAVE`, `VICTORY`, `AIRPLANE`, `ROBOT`) with real hand poses, front camera, and gear hiding. *(Visual only, your screen only.)* | [**Install**](https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-emotes-lite.user.js) · [Source](mods/n1-emotes-lite.user.js) |
| **N1 Victory Podium** | `1.0.1` | `Very Low` *(match end only)* | `Yes` | Match-end ceremony revealing the top 3 players on a hologram podium with celebration animations. | [**Install**](https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-podium.user.js) · [Source](mods/n1-podium.user.js) |
| **N1 Arrow FX Studio** | `1.0.2` | `Low` | `Yes` | Mix-and-match custom 3D arrow core, flight trail, wall impact, and hit/headshot effects (Flame, Sakura, Frost, Lightning, Rainbow, Starlight, Void) with custom dual-color pickers, presets, randomizer, and 3 saved combo slots. Open via `ARROW FX` button, `Alt+E` (Mac: `Option+E`), or `Ctrl+Shift+E`. *(Your own arrows, your screen only.)* | [**Install**](https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-arrow-fx.user.js) · [Source](mods/n1-arrow-fx.user.js) |
| **N1 Sound Studio** | `1.0.0` | `Very Low` | `Yes` | Custom synthesized WebAudio sound packs (`Cyber`, `Tactical`, `Fantasy`, `Arcade`, `Soft`) and per-event volume/pitch mixer for shots, hits, headshots, kills (with streak pitch climb), melee hits, and flag events. Open via `SFX` button, `Alt+K` (Mac: `Option+K`), or `Ctrl+Shift+K`. | [**Install**](https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-sound-studio.user.js) · [Source](mods/n1-sound-studio.user.js) |
| **N1 Hair Color** | `2.1.0` | `Very Low` | `Yes` | Adds a `HAIR COLOR` button to the Looks menu to pick custom hair, eyebrow, and beard colors per class or preset with live in-match application. | [**Install**](https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-hair-color.user.js) · [Source](mods/n1-hair-color.user.js) |
| **N1 Trophy Bow Switcher** | `1.0.0` | `Very Low` | `Yes` | Locally switches your own bow's visual appearance to Tournament Trophy Bows (`Tournament 1/2 Winner`, `Pelican Warrior`, `Golden`, or any official bow skin in `shopConfig`) on your screen only without modifying server data. Open via draggable `BOW` button, `Alt+B` (Mac: `Option+B`), or `Ctrl+Shift+B`. | [**Install**](https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-trophy-bow.user.js) · [Source](mods/n1-trophy-bow.user.js) |
| **No Fog & Dark Sky (Lite)** | `1.1.0` | `Low` | `Yes` | Lightweight moonlit night overhaul built for mobile & low-end devices: starry sky, moon, light clouds, procedural waves, diffuse map lamps, foliage wind sway, inline ACES color grading, CSS vignette, and ultra-light 512px dynamic-only player & bow moon shadows (`Alt+L` toggle; zero map shadow). | [**Install**](https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/no-fog-dark-sky-lite.user.js) · [Source](mods/no-fog-dark-sky-lite.user.js) |

### Squad, Camera & Quality of Life

| Mod | Version | FPS Impact | Mobile | Description | Install / Source |
| :--- | :---: | :---: | :---: | :--- | :--- |
| **N1 Squad Guard** | `1.2.1` | `Very Low` | `Yes` | Client-side bugfix/workaround for Narrow One's squad match-split bug; lets you request a new squad code in-match and optionally keeps squad chat visible. | [**Install**](https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-squad-guard.user.js) · [Source](mods/n1-squad-guard.user.js) |
| **Handy Utilities** | `1.4.2` | `Very Low` | `Partial` *(no Tab panel)* | Toggleable Tab-held info panel (your own position, facing, FPS, ping, own HP, session K/D — no opponent data) plus hit markers and headshot/kill sounds. | [**Install**](https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/handy-utilities.user.js) · [Source](mods/handy-utilities.user.js) |
| **Always Third Person** | `1.0.4` | `Very Low` | `Yes` | Preserves Narrow One's built-in third-person view (`Y` key) automatically across respawns and round starts. Press `Shift+V` (or tap the camera icon) to cycle back / front / first person. | [**Install**](https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/always-third-person.user.js) · [Source](mods/always-third-person.user.js) |
| **N1 Mod Studio** | `1.1.1` | `Very Low` | `Partial` *(PC recommended)* | Universal HUD Layout Editor (safe 6px drag threshold, lock, undo, numeric X/Y/Scale, `+ Pick UI`, and **`Capture Key UI (3s)`** for Tab/hold-key panels) + Event-layer Keybind Remapper for any mod. Open with `Alt+U` (Mac: `Option+U`) or `Ctrl+Shift+U`. | [**Install**](https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-mod-studio.user.js) · [Source](mods/n1-mod-studio.user.js) |
| **N1 Touch Deck** | `1.0.0` | `Very Low` | `Yes` *(built for mobile)* | Customizable on-screen virtual hotkey buttons (`Tap`, `Hold`, or `Toggle`) with finger-drag placement and lock so desktop-only mod hotkeys (`Tab`, `G`, `Alt+S`, `L`, `P`, etc.) work on phones and tablets. | [**Install**](https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-touch-deck.user.js) · [Source](mods/n1-touch-deck.user.js) |
| **N1 Replay Studio** | `1.0.0` | `Very Low` *(Low in playback)* | `Yes` *(Free Cam: PC)* | Serverless in-browser match recorder & spectator replay studio (IndexedDB up to 30 matches + `.n1replay` import/export, `0.25x–4x` speed, timeline seek, jitter-free 1st/3rd-person orbit & Free Cam, collapsible UI for mobile, plus **replay-only** hitbox & arrow trail debug overlays). Open via top-right `REPLAYS` pill, `Alt+R`, or `Ctrl+Shift+R`. | [**Install**](https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-replay-studio.user.js) · [Source](mods/n1-replay-studio.user.js) |
| **N1 Caster HUD** | `1.0.0` | `Very Low` *(spectate / replay only)* | `Yes` | Esports broadcast overlay for spectators and `N1 Replay Studio` playback: top scoreboard with customizable tournament/team names & live flag status, left/right team rosters with avatars, live HP bars, weapon classes, K/D/F, click-to-POV switching, event feed, and menu Demo Preview. Open settings with `Alt+C` / `Ctrl+Shift+C`. *(Hard-locked off during live play.)* | [**Install**](https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-caster-hud.user.js) · [Source](mods/n1-caster-hud.user.js) |

---

## Private / Invite-Only Collection

In addition to the public mods above, `shellne` maintains a separate **private, invite-only collection** of larger 3D, visual, and utility mods (not publicly downloadable):

| Category / Mod | FPS Impact | Mobile | Overview |
| :--- | :---: | :---: | :--- |
| **Custom Weapon Packs (4 themes)** | `Medium` | `Yes` *(PC for hotkeys)* | Standalone visual/audio weapon overhauls across 4 themes — **Sci-Fi Guns**, **Magic Circles**, **Divine Relics**, and **Enchanted Bows** — each paired with custom melee weapons and animations. |
| **N1 Emotes — Full Edition** | `Low` *(Medium in effects)* | `No` *(keyboard/mouse)* | Expanded emote pack featuring 24 emotes (including 10 cinematic ultimates), quick triggers, and full-scene **World Realms** visual transformations. *(Client-side only.)* |
| **3D Locker Room** | `Very Low` *(menu only)* | `Partial` *(tap presets only)* | Interactive 3D gallery in the main menu to inspect all of your skin presets up close. |
| **Moonlit Night Overhaul** | `High` | `Partial` *(heavy GPU)* | Full shader-pack style night atmosphere overhaul for Narrow One maps. |
| **Performance & Comfort Suite** | `Very Low` *(FPS Boost)* | `Partial` *(no Tab panels)* | Graphics scaling, visual comfort tweaks, and in-match performance/session diagnostics. |
| **N1 Minimap / Radar** | `Low` | `Yes` | Fair-play cyber minimap showing map layout, teammates, and flags *(never shows enemies in live matches)*. |

### Preview Gallery (Private Collection)

| Custom Weapon Packs — Sci-Fi Guns | Custom Weapon Packs — Sci-Fi Melee |
| :---: | :---: |
| ![Sci-Fi Guns](previews/weapon-guns.png) | ![Sci-Fi Melee](previews/weapon-melee.png) |

| Moonlit Night Overhaul | N1 Emotes — Full Edition | N1 Emotes — Full Edition |
| :---: | :---: | :---: |
| ![Moonlit Night Overhaul](previews/night-overhaul.png) | ![N1 Emotes Teaser 1](previews/emotes-teaser-1.png) | ![N1 Emotes Teaser 2](previews/emotes-teaser-2.png) |

*Private / invite-only — not open for public requests. Please do not redistribute private scripts.*

---

## Bug Reports

Found a bug or compatibility issue? Please submit it using the structured form below:

- [**Report a Bug**](https://github.com/4wmb9h9g77-jpg/narrow-one-mods/issues/new?template=bug_report.yml) · [**Open Issues**](https://github.com/4wmb9h9g77-jpg/narrow-one-mods/issues)

---

## License

MIT License — see [`LICENSE`](LICENSE).
