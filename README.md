# Apex Pursuit

Open-world arcade street racer, built in stages from the Phantom X1 concept sketch. **This is
Phase 5C, Hanagiri Winter:** the 10 km mountain lap becomes a journey through six places (a village,
a spruce forest, open avalanche slopes, an isolated high pass, a cliff road and a valley under a giant
mountain face), with real tree models, real 3D peaks and new landmarks in every weather, and a full
winter transformation in the Snow weather. The race now starts dead still on the grid, cars can no
longer drive up walls, and the wheels are realistic and stay on the car. Before that, **Phase 5B.1:**
1-, 2- or 3-lap races on Hanagiri Pass with the police joining halfway round lap 1 (or at
the start of lap 2), tested online with friends. Before that, **Phase 5B:** sprints and one-on-one touge battles on Hanagiri Pass, snow that lies on the road and
changes the grip, better wet handling, and a fixed ride on the mountain (no more bumps or pulling).
Before that, **Phase 5A, Hanagiri Pass:** a second venue, a 10 km mountain lap with snow, cherry blossom, torii
gates, a summit shrine and a new Snow weather. Pursuits, Air One and online play all work there
(see below). Earlier, **Phase 4F, smarter police:** squads that box you in, roadblocks with a gap to aim for, a pursuit
bounty, and a search you can hide from; plus searchlight shadows and floodlights that light the
cars. Before that, **Phase 4E, Air One:** a live police helicopter that chases you from Heat 3 with a real
searchlight, rotor wash and sound, and drops smoke, spike strips and shock charges; plus gravel
traps that drive like gravel and floodlights that light the track. Before that, **Phase 4D / 4D.1:**
background detail round the circuit, venues, and built-in music. Before that, **Phase 4C, the big visual upgrade:** GPU-painted road, kerb, grass, concrete and rock materials, real hills and mountain ranges around the circuit, three kinds of swaying trees, hillside forests, grass along the track edges, cooler aerial haze, a Natural (AgX) tone-mapping option, SMAA on Medium and a slight lens fringe. Before that, **Phase 4B.2:** rain that changes from showers to downpours, realistic lens drops, and a smoother frame rate (F3 timing breakdown, F4 benchmark, far fewer draw calls, dynamic resolution). Before that, **Phase 4B:** realistic police cars (patrol sedan, unmarked car, heavy pickup, light patterns, sirens, damage) and realistic rain (lit streaks, spray, no lens bubbles). Before that, **Phase 4A:** HUD layout fixes, rain on the lens redone, and a full camera set with a modelled cockpit (wheel, hands, live dash, mirrors, wipers). Before that, Phase 3B added the in-race HUD from the reference image: an analog rev dial with boost and nitrous
gauges, a tilted minimap that turns with the car, an event panel with a live leaderboard, gaps to
the cars around you, start lights with a random hold and jump starts, and named events. Earlier
phases added the menus and garage (3A), handling, weather and police (3C) and the graphics (3D). Racing seven AI rivals, online play with up to 4 friends, keyboard and
DualShock 4 with rumble all carry over.

Browser game: TypeScript + Three.js (WebGL 2). All textures, trees and sounds are generated at start-up;
the only image files are the four key-art pictures in `art/`.

## How to play (for friends: no install needed)

1. On this page click **Code → Download ZIP**, then unzip it anywhere (right-click → Extract All).
2. Open the `play` folder and double-click **`ApexPursuit.html`**. It opens in your browser
   (Chrome or Edge work best). That's it: you're racing. Everything is inside that one file,
   so it even works offline.

**Race online with friends, each at your own home:**
1. **One person hosts.** Install [Node.js](https://nodejs.org) (the LTS version), then in the game
   folder double-click **`Host online race.bat`** (Mac / Linux: `./host-online.sh`) and choose
   **1 Internet**. The first time it sets itself up and asks to download Cloudflare's free
   `cloudflared` tool (about 40 MB, once). It then shows a link like
   `https://some-random-words.trycloudflare.com/?room=friends`, copies it for you, and opens the
   race. Keep that window open while you play.
2. **Send the link** to your friends (WhatsApp, Discord…).
3. **Friends** either open the link in Chrome or Edge, or open their own `play/ApexPursuit.html`
   and go to **Online with friends → Join a friend** and paste it. Nothing to install.
   **Want your own music in online races?** Use your own `play/ApexPursuit.html` and paste the
   link. Music you add (Music → Add music) is kept per page address, and the host's link is new
   every time, so music added on the link page would be gone next time. The host can do the same:
   close the page the host window opened and paste the link into their own copy.
4. Everyone lands in the **lobby**: names, ping and who's ready. Press **Enter / ✕** when ready.
   The host sets the race in **Esc → Online: race / weather / time of day / laps** (e.g. Pursuit,
   rain, dusk, 3 laps) and presses **Enter / ✕** to start; it also starts by itself 3 seconds after
   everyone is ready.

Up to 4 friends race together; AI rivals fill the rest of the grid of 8 (and the police chase
everyone in a Pursuit race). Someone who joins mid-race waits for the next start. Someone who
drops out mid-race is replaced by an AI driver in their car. The link changes each time the host
starts hosting. Optional room password: everyone types the same one in the Online panel.

On the same Wi-Fi you can choose **2 Same Wi-Fi** instead: friends open the `http://192.168…`
address it shows. Other ways for friends at home (if `cloudflared` is blocked): Tailscale or
ZeroTier (a private network between your PCs), forwarding port 8080 on the host's router, or
running `server/relay.mjs` on a free Node host (Render, Fly.io) so nobody has to host.

**Controls:** W A S D or the arrow keys, Space handbrake, Shift nitrous, C camera, Esc pause.
A DualShock 4 or Xbox controller works too (full table below).

**If it's slow:**
- Laptops with two graphics chips often run browsers on the weaker built-in one. Windows
  Settings → System → Display → Graphics → add your browser (`chrome.exe` or `msedge.exe`) →
  **High performance**, then fully close and reopen the browser. In Chrome you can also turn on
  `chrome://flags` → **Force high performance GPU**. On ASUS laptops, check Armoury Crate's
  GPU Mode isn't **Eco**.
- Pause → Settings → **Graphics**: **High** is the best balance on a gaming laptop. On **Ultra**, leave **Ambient occlusion** off unless you have frame rate to spare (it draws the whole scene twice). Medium or Low for built-in graphics chips. **Graphics chip** in the same menu shows
  which chip the game is drawing on.
- Press **F3** for the frame-rate overlay, **F4** for a 30-second benchmark.

---

## Run it

```bash
npm install
npm run dev          # dev server with rebuild-on-save → http://localhost:5173
npm run build        # dist/index.html: one self-contained file, works offline (just open it)
npm run build:play   # same, and copies it to play/ApexPursuit.html (the file friends double-click: commit it)
npm run build:cdn    # dist/cdn/index.html: small file, loads Three.js from jsDelivr
npm run typecheck
npm run test:physics # headless checks: handling, jumps, walls, car contact, and a full 8-car, 3-lap race
```

Needs Node 18 or newer.

## Controls

| Action | Keyboard | DualShock 4 | Xbox pad |
| --- | --- | --- | --- |
| Accelerate | W / ↑ | R2 | RT |
| Brake / reverse | S / ↓ | L2 | LT |
| Steer | A D / ← → | Left stick | Left stick |
| Handbrake | Space | ✕ | A |
| Nitrous | Shift (or N) | □ | X |
| Change camera (chase near / far, hood, bumper, cockpit, cinematic) | C | △ | Y |
| Look back / horn | B / H | ○ | B |
| Look left / right | Z / X | Right stick ◂ ▸ | Right stick ◂ ▸ |
| Look around (springs back) | Right-button drag | Right stick | Right stick |
| Shift up / down (manual gearbox) | E / Q | R1 / L1 | RB / LB |
| Change paint | V | D-pad ◂ ▸ | D-pad ◂ ▸ |
| Rejoin the circuit | R | Share | View |
| Pause / settings | Esc (or P) | Options | Menu |
| Fullscreen | F | Pause menu | Pause menu |
| Performance overlay | ` (backquote) | Pause → Settings | Pause → Settings |

On-screen prompts switch between keyboard, PlayStation and Xbox glyphs based on the device you
last touched. Menus work with D-pad or stick, ✕ to select, ○ to go back.

## Controller compatibility

- The pad appears to the page only after you press a button on it (a browser privacy rule).
- **Rumble** uses `gamepad.vibrationActuator.playEffect('dual-rumble')`. It works for a DualShock 4
  over USB or Bluetooth in Chrome and Edge. Firefox and Safari support is partial; where the
  browser exposes no actuator the game simply runs without rumble.
- What you feel: heavy motor = engine load, collisions, landings, gear changes; light motor =
  tyre slip, grass and kerbs, nitrous, high-speed buzz. Pause → Settings has an on/off switch,
  a strength slider and a test button. Xbox pads also get trigger rumble.
- Browsers that do not remap the DualShock 4 (`mapping` is empty) fall back to a raw DS4 layout.
- The light bar and touchpad are not reachable through the Gamepad API; they are planned for the
  polish stage through WebHID, as an optional extra.
- If the game is embedded in another page and the pad is ignored, open it in its own tab: some
  hosts block Gamepad access inside frames.
- A native PS4/PS5 release is a different project (a Unity or Unreal port). This build is for a
  DualShock 4 on PC, Mac, Steam Deck or any browser with the Gamepad API.

## New in Phase 10A: street props, Japanese signs and shop interiors (step 1 of the realism plan)

This is step 1 of the plan that takes Tokyo towards the Forza / anime night look, one layer at a time: shapes, base colour, dirt, shading, lights, fog, rain, glow and grain. It is also the first step towards moving the game to **Godot 4**: every prop placement is also written to `props.json`, ready to load there.

- **About 139,000 street props**, placed by rules from the building data: bicycles and vending machines at shopfronts, air-con units on walls, utility poles with transformers along the streets, power lines hanging between the poles, paper lanterns, crates, bins, cones, barriers and road signs. Each prop type is drawn as one instanced batch near the camera, and the solid ones (poles, vending machines, barriers, bins) can be hit.
- **Real Japanese shop signs**: 72 sign designs lettered with five Japanese fonts (OFL), glowing at night with a slight flicker.
- **Shop interiors behind the glass** (konbini shelves, izakaya, cafe, clothes, pharmacy, bar, laundry, office), drawn with interior mapping, so a flat window shows a room with depth.
- Tools: `tools/city/street_tex.py` (signs and rooms), `street_props.py` (procedural Japanese props), `pack_props.py` (Poly Haven props reduced and baked in Blender), `place_props.py` (placement and wires).

![Street at night](docs/10a/street.jpg)
![Signs](docs/10a/signs.jpg)
![Poles and wires](docs/10a/wires.jpg)

Next steps in order: light from lamps, shops and vending machines baked onto the roads on your GPU; rain reflections, ripples and splashes; fog; glow and film grain; NPC traffic; online free roam; race types for each map; then the Godot 4 version.

## New in Phase 9: new Tokyo buildings lit by an overnight Blender bake, new cars, Forza-style garage

- **New Tokyo buildings (9A, in the game since 9C).** Every PLATEAU building is rebuilt from its real
  shape: textured walls from 12 Poly Haven materials (tile, plaster, concrete, brick, metal, glass curtain
  walls), a tint per building, windows by floor and bay, shopfronts with glass or shutters, awnings,
  vertical and band signs, balconies, ledges, parapets and rooftop units. No two streets look alike any more.
- **Baked light.** `tools/city/bake9/` (the ApexCityBake kit) runs Blender Cycles on your own GPU, one chunk
  per Blender run: the sky light (soft shadows in street canyons, under balconies, at the foot of walls) and
  the street lamps' light at night, for all 178 chunks (359 light map pages). `tools/city/game_city3.py`
  packs the buildings and their light into the game's chunks (deltas, byte planes, gzip: about a third of the
  raw size) with 512 px light maps.
- **At night** windows light up by the building's use (homes warm and sparse, offices cool and busy, the odd
  TV), shops glow along the street, neon signs flicker, and the lamps' light lies on the walls. In the rain the
  walls go dark and shiny. Balconies, ledges and rooftop units are drawn within about 320 m of the camera.
- **New cars and garage (9B).** 12 cars from Sketchfab (credited in the game; their models stay out of
  this repository), credits (CR) earned in races and spent in the Autoshow, and a Forza-style garage: tiles
  for paint, livery, rims, calipers and underglow, and upgrades (engine, forced induction, intake, exhaust,
  transmission, tyres, brakes, suspension, weight, aero) that change how the car drives and its PI and class.

![Dusk](docs/9c/dusk-street.jpg)
![Night, shops](docs/9c/night-shops.jpg)
![Night in the rain](docs/9c/night-rain.jpg)
![From above](docs/9c/dusk-above.jpg)

## New in Phase 7D: Tokyo free roam and the city map

- **Free roam** (home menu, on Tokyo): the whole map is yours, no circuit to keep to. R sets the car back on its
  wheels where it is. The event panel names the neighbourhood you're in (25 of them, Shibuya to Kagurazaka).
- **City map** (G, the touchpad, or D-pad down): the streets of Shibuya, Shinjuku and Minato drawn from
  OpenStreetMap, the neighbourhood names, the race circuit and you. Click (or ✕ / A) to drop a waypoint, right-click
  (or □ / X) to clear it, wheel or triggers to zoom. The game waits behind it.
- **Waypoint:** a yellow beam of light on the spot, and a pin on the minimap (held at the edge when it's far away).
- **Minimap:** the city's street map under the circuit in Tokyo, in races too.

![The city map](docs/7d/city-map.jpg)
![Free roam](docs/7d/free-roam.jpg)

## New in Phase 8: Forza-style home, garage, race types and driving line

**Home as a tile board (8B).** The home screen is now a Forza-style board: a tab bar along the top (HOME · RACE ·
CARS · ONLINE · PROGRESS, switched with Q / E, L1 / R1 or LB / RB, or a click), your car's class and performance
index, your driver name and Speed Points on the right, and a 6 × 3 grid of big and small tiles under it. The colours
are our own (deep teal glass, a colour band per kind of tile, a white frame on the tile in focus). Every tile does
something: free roam or the Tokyo world map, quick race, race types, online, settings, music, garage, drift zone,
photo mode and drone mode (free roam straight into photo mode, with the panel tucked away). Race lists every race type
and the three venues; Cars has change car, paint & livery, wheels, performance and your editions (pick one with a
click); Online and Progress show your room, Speed Points, next unlock, best lap and cars owned. Barn finds and online
free roam show as "Later phase" and can't be picked yet.

**Garage (8C).** Sections on the left with search (Exterior, Wheels & brakes, Lights, Performance, Change car,
Driver, Game stats, Help, Settings), the car in the middle with its name and a rarity tag, and the tuning panel on the
right: main metrics (acceleration, speed, controllability, strength, nitrous), paint swatches and a custom colour,
**colour saturation** and **reflections** sliders, **body material** (gloss, metallic, pearl, matte), **style**
(racing stripe, twin stripes, side stripe, two-tone, fade) with its own colour, **prints** (race-number roundels,
speed lines, a chequered band), and **Random** / **Default**. An icon rail on the far right jumps between sections and
stops or starts the turntable; drag across the car to turn it. Stripes and prints are drawn on the paint in the car's
own space, so they fit the Phantom X1 and the imported cars alike.

**Race types (8D).** Besides circuit, pursuit, sprint and touge: **Drift zone** (on your own, every drift held scores,
the total earns a medal), **Time attack** (your best lap against the venue's par time), **Speed traps** (cameras on the
three fastest points of the lap, the best speed through each counts, the average earns a medal) and **Elimination**
(the full grid; each time the leader starts a lap, the last car is out). Gold, silver and bronze pay 900, 500 and 250
Speed Points. These run offline; online races stay circuit or pursuit.

**Driving line (8A).** Chevrons along the racing line ahead of you, as in Forza: blue where your speed is fine, yellow
where you'll need to ease off, red where you must brake now. The colour comes from your speed, the safe speed at each
chevron and the distance left to slow down, so arriving slower turns the red yellow, then blue. Works on the Proving
Grounds, Hanagiri Pass and Tokyo. Settings → Driving line: Full, Braking only, Off.

| | |
|---|---|
| ![](docs/8/home.jpg) | ![](docs/8/race-tab.jpg) |
| ![](docs/8/cars-tab.jpg) | ![](docs/8/progress-tab.jpg) |
| ![](docs/8/garage.jpg) | ![](docs/8/event-card.jpg) |
| ![](docs/8/line-proving-grounds.jpg) | ![](docs/8/speed-trap.jpg) |
| ![](docs/8/line-tokyo.jpg) | |

## New in Phase 7E: Tokyo's look, step by step

Following the eight steps of the alley video (model → base colour → texture → shading → lighting → fog → rain →
post), as real-time effects for the whole city:

1. **Model:** road markings from OpenStreetMap (centre lines, solid yellow on main roads, lane dividers, edge lines,
   6,679 zebra crossings) and 2,964 traffic signals at OSM's signal points; fuller street trees.
2. **Base colour:** darker asphalt, light pavers, grass.
3. **Texture:** cracks, repair patches, oil stains and manhole covers on the asphalt; pavers in a running bond; worn
   paint; grime at the foot of the walls and streaks down the facades.
4. **Shading:** glass that reflects; in the rain the ground soaks dark, puddles gather and mirror the lights, facades
   go glossy.
5. **Lighting:** the street lamps' light streaks across the wet road; homes show the blue flicker of a TV now and
   then; the traffic signals run a real cycle (the two directions take turns).
6. **Fog:** a glow round every lamp and a cone of light under it, stronger in rain and haze.
7. **Rain:** the city's lamps light the falling rain.
8. **Post:** the existing bloom, grade and grain, which the glowing lamps now feed.

Also fixed: the speckle on building fronts (the window pattern was worked out from world coordinates too big for a
GPU float; it now measures from each building's own origin), and facade slivers that bled into each other in the
atlas (strips too thin for detail get their average colour instead).

| | Before | After |
|---|---|---|
| Dusk | ![](docs/7e/dusk-before.jpg) | ![](docs/7e/dusk-after.jpg) |
| Night, rain | ![](docs/7e/night-rain-before.jpg) | ![](docs/7e/night-rain-after.jpg) |

**Google 3D city (test):** Settings › Google 3D city streams Google's Photorealistic 3D Tiles as Tokyo's backdrop
with your own Map Tiles API key (it stays in your browser). Google's terms forbid saving the tiles or building
anything from them, so the game keeps its own city for roads, heights and walls and only draws Google's mesh, with
Google's logo and the data credits on screen. If the tiles don't load, the game's own city stays.

## New in Phase 7C: Tokyo looks the part (2025 data, light, expressways, night)

- **Newer buildings:** the 2025 PLATEAU models of Shibuya, Shinjuku and Minato wards replace the
  2020 set: 111,582 buildings, 21,498 of them photo-textured (about 40% more of the map has photo
  textures than before). The 2025 tiles share one big photo per tile, so `tools/city/plateau25.py`
  splits them into single buildings and keeps each one's floors and use (homes / shops / offices).
- **Sharper walls:** each 512 m chunk gets a 2048 px WebP atlas filled wall by wall (UV islands cut
  out of the photos), with the pixels going where the camera looks: walls at street level that see
  the sky first, roofs and walls hidden against a neighbour less. About 2-5 px per metre on the
  street, against 0.5 before.
- **Baked light:** every building vertex knows how much open sky it sees (worked out from a 2 m
  height map of the whole city), so street canyons and the foot of tall blocks fall into shade.
- **Expressways and bridges:** PLATEAU's 2025 bridge models (decks, walls, piers) where it has them;
  elsewhere concrete decks with parapets and piers are built from OpenStreetMap. The bare road ribbons
  that showed as black strips overhead are gone. Overpasses above the race line stay; anything lower
  than 5 m over it is cut away.
- **Untextured blocks:** Tokyo facade colours (white and grey tile, beige, brick, dark grey) and rows
  of dark glass.
- **Night:** windows light up floor by floor from each building's real floor count: homes warm and
  sparse, offices cool and busier. On photo-textured buildings the photo's own dark windows light up.
  Shop fronts glow along the street, shops carry neon (vertical signs and bands, six colours), and
  20,653 street lamps line the main roads with pools of light. Far away the windows melt into an
  even glow (no flicker).
- **Smaller downloads:** the geometry is gzip-compressed. On the web each chunk is one binary file
  (`city/c_<x>_<z>.bin`); opened from a folder, the game reads the script form (`.js`) as before.

![Tokyo 7C, dusk](docs/7c/tokyo-dusk.jpg)
![Tokyo 7C, night](docs/7c/tokyo-night.jpg)

## New in Phase 7B: Tokyo (Shibuya to Shinjuku) — first drive

A new venue, **Tokyo**, built from real map data: about 7 km by 7 km of Shibuya, Shinjuku, Yoyogi
and Minato, with the real streets, the real ground heights and textured 3D buildings.

- **The lap:** a 9.5 km street circuit, Shibuya → Shinjuku 3-chome → Koshu-kaido → Yamate-dori →
  Tomigaya → Inokashira-dori, on the real roads and slopes.
- **Streaming:** the city is cut into 281 chunks of 512 m. Chunks within 950 m of the car load
  as you drive (one is built per frame) and are dropped beyond 1350 m. They live in `play/city/`
  next to the game file, so the game still opens straight from disk.
- **Buildings:** PLATEAU 3D buildings with their photo textures where PLATEAU has them; OSM
  outlines extruded where it doesn't. Trees from OSM.
- **Shadows on the ground:** ambient occlusion baked in Blender (Cycles) for the whole map, 780
  tiles, packed per chunk.
- **Collision:** building walls from the OSM outlines and from the PLATEAU roof outlines. Nothing
  stands within 8 m of the race line (a few PLATEAU decks and canopies used to).
- **Online:** works like the other venues (tested with the relay).

Not done yet: free roam, the city map, Forza-style race types, traffic, night lighting (windows,
street lights, neon), proper decks for the elevated expressways (they show as thin dark strips),
and a far view beyond 950 m.

Map data © OpenStreetMap contributors (ODbL). Heights: 国土地理院 (GSI) elevation tiles. Buildings:
Project PLATEAU, MLIT (CC BY 4.0). The chunk data is built by `tools/city/` and is not in git.

![Tokyo, the start in Shibuya](docs/7b/tokyo-start.jpg)
![Tokyo, Yamate-dori](docs/7b/tokyo-yamate.jpg)
![Tokyo, back streets](docs/7b/tokyo-back-streets.jpg)

## New in Phase 6D: police you can outrun (moderate, real-police feel)

6C made the police too much. Now:
- **No SWAT vans in the chase.** The chase is patrol cars (2 / 3 / 3 / 4 / 4 by Heat) and unmarked
  cars (from Heat 3); the SWAT vans only stand at roadblocks.
- **They chase everyone.** Every racer is fair game, the AI rivals as much as the players (online
  too): each player draws the nearest unit first, the rest of the force spreads over the field.
  Heat comes from the police chasing a player, not from them chasing rivals.
- **Moderate Heat.** It builds more slowly (0.016 per second in sight, 0.006 per second over time;
  a speed camera adds 0.3).
- **Room to get away.** Fewer units sent ahead to cut you off (1 / 1 / 1 / 2 / 2); rams come in a
  little slower and PIT attempts are rarer, so a good driver can dodge and sprint clear.
- **Spike strips you can see coming,** and fewer of them: ground strips from Heat 4 (every 34 s),
  each with a cone and a blinking red lamp at both ends. Air One drops only smoke at Heat 2; spikes
  and charges from Heat 3, every 16 / 13 / 10 / 8 s at Heat 2 / 3 / 4 / 5.
- **Tyres recover:** a ground strip's flat lasts 4 s, Air One's 9 s (it used to last to the end of
  the lap, minutes on Hanagiri).
- Roadblocks from Heat 2 on Hanagiri, Heat 3 on the Proving Grounds. The police still join early
  (6C) and still steer round each other and the rivals.

## New in Phase 6C: a harder, coordinated police force

Players found the police easy to shake: units bumped into rivals and each other, the helicopter's
drops were rare, and a leader could run away. Now:

- **They come out sooner.** A quarter of the way into the race on the short lap (three-quarters of
  the way round lap 1 of 3); on Hanagiri a third of the way round a 1-lap race (was halfway),
  0.45 laps into 2 laps, 0.7 into 3.
- **A bigger force, a Heat sooner.** Units on the road by Heat 1..5: 3 / 4 / 5 / 6 / 7 (were
  2 / 3 / 4 / 5 / 6). The heavy pickup joins at Heat 2, the unmarked car at Heat 3. Heat builds
  faster while they are on you.
- **They drive round each other and the rivals.** A unit's driver now steers round the other police
  cars and every racer except its own target (before, it only knew about the obstacles). In the
  close chase it goes round anything in its way, on the side with more room, and doesn't drive into
  the back of it.
- **Nobody runs away.** More units are sent ahead to cut off a runaway (1 / 2 / 2 / 3 / 3 by Heat,
  200-320 m ahead), and a unit left far behind out of sight is brought back into the chase sooner
  (230 m, was 380 m).
- **Roadblocks from Heat 2, spike strips from Heat 3**, on every map (were 3 and 4), a little more
  often.
- **Air One from Heat 2** (the default; Settings → Air support has From Heat 2 / 3 / 5 / Off; a saved
  "From Heat 3" moves to Heat 2 once). Its drops start at Heat 2: smoke and spike strips, every
  ~10 s; shock charges join at Heat 3; every 8 / 6.5 / 5 s at Heat 3 / 4 / 5. It keeps you in its
  light from 175 m (was 140 m).
- Online: the host runs the police as before; guests see the same force.

In the 7-minute pursuit audit (a robot in the player's seat), some unit was within 60 m of the
player 59-73 % of the time (was 50 %), and Air One dropped 16-19 times (was 6) on the short
circuit and the mountain.

## New in Phase 6A: real skies, real materials and baked shadows on Hanagiri (Blender + Poly Haven)

All the new assets are from **Poly Haven** (https://polyhaven.com), CC0 (public domain). Blender did the
heavy work on the player's PC overnight; the game only loads the results.

### Real photographed skies
Hanagiri's sky now has a real sky photo (an HDRI, cut to the sky half and stored as a 2048-pixel
WebP) behind the game's own drawn clouds, sun, moon, stars, shooting stars and northern lights:

| Time | Clear | Cloudy | Rain / Snow |
|---|---|---|---|
| Dusk | Qwantani Dusk 2 | Belfast Sunset | Kloppenheim 01 (overcast) |
| Night | Kloppenheim 02 (stars) | Kloppenheim 07 (overcast) | Kloppenheim 07 |

Each photo is turned so its sun (or moon) sits where the game's is, and recoloured to the game's own
colours for that time and weather (so the land, the fog and the light still match). At night the photo
is fainter, so the drawn stars and aurora lead. The car paint and the wet road reflect it too (the
reflection map is rebuilt once the photo has loaded). Only one or two photos are in video memory at a
time (about 13 MB each with mipmaps).

![The skies: clear dusk, cloudy dusk, rain, clear night with the aurora, snow at night](docs/6a/skies.jpg)

### Real materials
- **The road:** Poly Haven's Asphalt 02 (colour and surface bumps) at about 2.5 m per repeat.
- **The land, up close:** within about 150 m of the camera, real forest floor, rock face (on the
  steep ground) and snow detail is mixed into the land's own colours: the photo gives the light and
  shade, the game keeps the hues. Further away it fades out, so there is no visible tiling.

### Soft shadows baked in Blender
Blender (Cycles, GPU) baked ambient occlusion for the land, the road and the shoulders, 120 m either
side of the whole 10 km road, from the game's own scenery: under trees and rocks, along guardrails
and walls, round houses. 70 tiles of 256 m; two layers (within 3 m: contact shadows at 0.5 m per
pixel; within 14 m: sky shadow at 1 m per pixel), packed into two grey atlases (about 0.4 MB to
download, about 30 MB of video memory as one-channel textures). They darken the sky light and
reflections, and a little of the sun and headlight light. They work in every time and weather.

![Without (top) and with (bottom) the baked shadows](docs/6a/ground-shadows-before-after.jpg)

How it was made (all in `tools/`):
1. `tools/blender/export_scene.py` copies Hanagiri's scenery out of the running game (world space).
2. `tools/blender/bake_hanagiri.py` (run by `bake_hanagiri.bat`, Blender 5.3 in the background, no
   internet needed) rebuilds it in Blender, splits the ground into tiles and bakes them; it also
   makes game-sized copies of the Poly Haven skies and materials. About 7 s per tile on an RTX 3050.
3. `tools/prep6a.py` packs the tiles into the atlases and grades and crops the skies.

Costs: the land and road do three more texture reads per pixel for the shadows and up to five for the
close-up detail; no new draw calls. About 90 MB more video memory in all.

### 6B: the houses, and stronger shadows
- Roof tiles, timber, stone and concrete on Hanagiri's buildings now carry Poly Haven photo detail
  (Grey Roof Tiles 02, Weathered Planks, Rock Face 03, Concrete Wall 003), mapped by world position
  from three sides, fading out beyond about 120 m. The buildings keep their own colours.
- The baked ground shadows are stronger: contact shadows at full strength (were 85 %), sky shadow
  80 % (was 60 %), and they dim 60 % of the direct light (was 45 %).

![Hanagiri's houses at dusk](docs/6a/houses.jpg)

### Not done yet
- The other venues keep the drawn sky.

## New in Phase 5E: a title screen, a Forza-style chase camera, and a smoother Heat 3

### Title screen and attract film
The game now opens on the Cycles still from the trailer (the black GT3 RS at blue hour) while it
loads. When loading is done, the bar goes and a pulsing prompt appears: **Press Enter to start**, or
**Press ✕ / A to start** when a controller is connected (the prompt follows the pad you plug in).
Clicking also starts. If nobody answers for 2.5 seconds, the trailer fades in over the still and
loops, muted, until someone presses a key, a button or clicks; then the home menu opens. The key
press that leaves the title screen is not passed on to the menu.

The film is `art/attract.mp4` (720p, about 6 MB), played from next to the page. Without it (an old
folder, a blocked file), the title screen simply keeps the still.

![Title screen](docs/5e/title.png)
![The trailer playing behind the prompt](docs/5e/title-film.png)

### Chase near, framed like Forza Horizon
Chase near now sits where Forza Horizon's close chase camera does: right behind the car, about
1.75 m above the road (roughly 1.35× the GT3 RS's roof height) and 5 m behind the car's centre,
looking about 9° down, just over the roof, with the horizon a little above the middle of the screen
and the car filling the lower middle. (5E.1: the first version was 2.2 m high and looked down too
steeply.) The height can be changed in **Settings → Chase camera height**, from 1.20 m to 2.60 m
in 5 cm steps. It stays almost locked behind the car
(less swing in a drift), uses a narrower field of view that widens less with speed, and moves like a
camera on a soft arm: it drops back a little as the car pulls away and closes in (and rises a touch)
under hard braking. Chase far is unchanged. All of it is in `CAMERA` in `src/config.ts`
(`chaseDistance`, `chaseHeight`, `chaseAim`, `chaseSurge`...).

![Chase near](docs/5e/chase-near.jpg)

The GT3 RS's own numbers were checked against the real car: 0–100 km/h in 3.1 s (real: 3.2 s),
0–200 km/h in 10.6 s (real: 10.6 s), and 100–0 km/h in about 26 m, so the acceleration and
braking were left as they were; the new camera movement is what makes them feel heavier.

### Heat 3 and the police: less work per frame, no hitch when they arrive
- The roadblock's SWAT vans used to be built the moment the first roadblock went up (Heat 3): new
  meshes, textures and shaders in the middle of a frame. Four are now built with the race, and every
  police model (all levels of detail), the vans, the drops and the obstacles are compiled and their
  textures sent to the GPU before the start.
- Fewer real flashing lights: Ultra and High use 2 (were 4 and 3), Medium 1. Each one was paid for
  by every pixel on screen for the whole race; the glowing road cards do the rest of the look.
- Police cars drop their small parts from 40 m (was 60 m): six units close by were about 300 draw
  calls.
- The helicopter searchlight's real shadow uses a 1024 map on Ultra too (was 2048).

### Police on the mountain stay on the road
Inside the chase range, a unit used to aim straight at its target and chase its speed, so in
Hanagiri's hairpins it followed the target off the outside of the bend. Now the aim point is kept on
the road, no unit chases faster than the racing line's speed for the corner coming up (a little more
on straights), and in tight bends the racing line does most of the steering. In the 10-minute
pursuit audit on Hanagiri, units written off fell from 5 to 1, and some unit was within 60 m of its
target 68 % of the time (was 51 %).

### Tyres
Checked from a low camera beside the road at speed: the GT3 RS's tyres sit on the road, round, with
no gap or sinking.

![Tyres from road level](docs/5e/tyres.jpg)

## New in Phase 5D.2: a real aurora, planted tyres, two glitches fixed, and a police force that works on Hanagiri

### Northern lights, only in a few places
- **Where:** the aurora is no longer over the whole lap. Each race picks two or three stretches where the sky
  opens up: the fields out of the village, the open slopes of the switchbacks, the pass above the tree line,
  and the valley. It fades in over about 200 m as you drive into a stretch and fades out as you leave.
  Online, every player gets the same stretches (the pick is seeded by the race).
- **Look:** drawn as it looks from the ground, like your reference picture:
  - one to three ribbons, each a curtain with a sharp, bright lower edge;
  - the edge snakes up and down across part of the sky;
  - saturated green, turning cyan where the curtain folds side-on;
  - fading upwards in faint vertical rays.

  Night is full strength, dusk is faint, Snow shows it only through gaps in the cloud, and Rain has none.
  Under it the snow, the road and the paint pick up a green tint.
- **Stars:** far fewer: mostly faint, a handful of bright ones, dimmed near the horizon. Behind a bright curtain
  they disappear. The Milky Way is a soft glow now, not a glitter.

![Northern lights](docs/5d2/northern-lights.jpg)

### Tyres that sit on the road
- **Contact shade:** every car now has a dark shade round each tyre's contact patch, as well as the soft
  shadow under the body. The police cars have both too (they had none before). The cars look planted,
  most of all on a wet road at night.
- **Inside the rims:** the inside of each rim's barrel is now shaded. At dusk and at night it used to be lit
  as brightly as the rim's face, so the wheels looked lit from inside.
- **Brake glow:** the glowing brake discs only show after really hard braking, as a dull red.
- **Garage, the car park:** the car park was a fan of 22 m triangles that stood up to 20 cm above the ground
  the car stands on, so the showroom car's tyres sank into the concrete and its joints ran across the
  wheels. It now follows the ground in 1 m rings. The showroom car also sits on its springs, with its
  contact shadow on the ground (that shadow used to be drawn under the land).
- **Garage, colours:** the edition's own rim and caliper colours are now choices of their own ("Factory").
  Every rim colour shows on the GT3 RS's real wheels.
- **Measured:** the drawn tyres sit within 2 mm of the road at rest. A new test checks the wheel layout at
  rest and at 100 km/h.

![Tyres](docs/5d2/tyres.jpg)

### Glitch: the streaked wall in the snow sky
The "sky" that looked like a giant streaked wall (at the forest exit into the switchbacks, by the rock
cutting) was the Snow weather's distant tree-line band. It is a 120 m tall ring 640 m round the forest,
cut from the winter photo. The road runs out through that ring, so there the band stood a few dozen metres
away and filled the sky. It now only shows as a distant tree line: it fades out when it is closer than
about 400 m. The palm-like "young spruce" bushes, which looked like ghostly ferns by the road, are now
small spruces.

![The same spot now](docs/5d2/snow-sky-fixed.jpg)

### Glitch: the start line floating in the air
The white strip across the grid at roof height was the cars' night headlight beam. It is a flat card
34 m long, fixed to the car. On the start straight the road falls away from the cars, so the far end of
the card stood a metre above the road, and its edge showed as a floating white line. The beams, the
tail-light glow and the police cars' red and blue pools now lie on the ground, point by point, every frame.

![Start line](docs/5d2/start-line.jpg)

### The police on Hanagiri: what was broken, and what is fixed
A recorded pursuit race on each map (`tools/pursuit-audit.ts`) showed this on Hanagiri before the fix:
- the two units dropped 400–1,500 m behind and stayed there for the whole race;
- Heat never left 1, so there were no roadblocks, no spikes and no helicopter;
- a unit was within 60 m of its target 5 % of the time, and of you 0 %.

What was wrong, and what changed:
- **The catch-up rule:** the rule that brings a unit back when it falls hopelessly behind had its sign the
  wrong way round. It only ever moved a unit that was far *ahead*. Now a unit more than 380 m behind
  (×1.4 on the mountain) that can't see you is brought back: close behind you, or up the road ahead of you.
- **Interceptors:** units are now sent ahead of you, out of sight round a bend or over a crest. They roll on
  slowly in your lane until you catch them, then become the rolling block in front of you. Any unit that
  finds itself ahead of you waits the same way (before, it drove off).
- **Air One** calls out where you are and how fast you're going, and sends a unit ahead to cut you off.
  For example: *"Air One: suspect doing 212 through the switchbacks. Unit four, get ahead of them and
  block."*
- **Heat** creeps up while the police are out, faster when you have run away from the field. On the long
  mountain lap, roadblocks start at Heat 2.
- **Runaway leaders:** a human leading by more than ~320 m now draws the police. It gets most of the
  units, the interceptors, the roadblocks and Air One. Before, the police went for whoever was nearest.
  Online, the units share themselves out between players: a car that is already chased by several counts
  as further away.
- **Roadblock sites:** a straight or gentle bend, with 150 m of road before it in clear view (no crest, no
  blind bend). Never in a gallery, on a bridge or in a sakura tunnel.
- **Units on the road:** they spawn and respawn on Hanagiri's road surface. They drive with a little more
  margin on the mountain. A unit that leaves the road is replaced sooner.
- **Radio:** calls name the mountain's places (the forest climb, the switchbacks, the high pass...).
- **Online fixes:** the saw horses were never sent online (they were missing from the list of kinds), and a
  barrier broken on the host stayed whole on a guest. Both are fixed.

Results now (same recorded race):
- **Hanagiri:**
  - Heat reaches 5 and the helicopter comes out;
  - 6–8 roadblocks a race, every one on the road 100–1,100 m ahead of you;
  - a unit is on your tail 45–60 % of the time;
  - units are on the road surface 96 % of the time.
- **Proving Grounds:** the police get there too: 3.1 units out on average, against 1.9 before, and Heat 4.

### SWAT van roadblocks you can smash through
- **The layout:** two SWAT vans parked nose to nose at an angle across the road, lights going. In the gap
  between their noses is a wooden barricade with amber lamps. Concrete continues past the vans' tails to
  the road edges.
- **The vans** are a dead stop: hit one and you stop.
- **The barricade** is the way through. Hit it above walking pace and it smashes: planks, posts and lamps
  fly off tumbling, with sparks, splinters and a loud crack. You keep about 86 % of your speed and take a
  knock that you feel in the camera and the pad.
  - The pieces lie on the road for a while, then sink away.
  - Online, the host decides when it breaks and every guest sees it break.
  - Driving through it still earns the roadblock bounty.
- **Heat 4+:** a spike strip goes down across the approach to the gap.
- **The heavy unit** (from Heat 3) is now the SWAT van, a slow, heavy blocker. It used to be a pickup.

![Roadblock](docs/5d2/roadblock.jpg)
![A chase on Hanagiri](docs/5d2/police-chase.jpg)

### Performance
Main view, High quality, dusk, headless Chrome:
- village: 2.25M triangles, 225 draws;
- sakura tunnel: 1.98M triangles, 223 draws;
- a SWAT roadblock in view with the police out: 1.88M triangles, 268 draws.

The SWAT van is ~7.6k triangles near, ~2.4k at mid distance. The barricade is ~2.9k triangles, and its
pieces throw no shadows. The car pack grew by 1.1 MB (van and barricade at 512 px textures).
**The RTX 3050 frame rate still needs your F4 run.**

### Credits
"SWAT Police Van" by Zack_Hawley and "Road Block" by Louis, both CC-BY-4.0, are credited in About.

### Tests
`npm run test:physics` passes 73/73. These are new:
- **5D.2: tyres on the road:** every car's drawn tyres stay on the road under them (Phantom X1, police
  cruiser, SWAT van; at rest and at 100 km/h).
- **5D.2: police on Hanagiri:** a full pursuit race. It checks:
  - a unit is on your tail for a good share of the race;
  - Heat reaches 4 or more;
  - every roadblock is on the road 100–1,100 m ahead of you, across your path;
  - units stay on the road surface.
- **5D.2: a runaway leader draws the police:** while you are well clear in the lead, at least as many units
  chase you as everyone else put together.
- **5D.2: the barricade breaks, the vans stop you:** at 80 km/h into the barricade, you go through at about
  80 km/h (86 % kept). Into a van, you stop dead.
- **Online test:** a guest sees the SWAT roadblock where the host put it, and when the host smashes the
  barricade, the guest's breaks too.

Two older tests were updated to match:
- **The 4F "through the gap" test** steered by track offset, which hardly turned the wheel at speed. It
  only got through because its roadblock happened to be on a straight; it now steers at a point on the line.
- **The 3C roadblock test** measures the gap without the barricade, because the barricade now fills it.

## New in Phase 5D.1: northern lights, real police cars, an EC135 and pagoda houses

### Northern lights
The sky now has an aurora to the north. It is drawn as real curtains: two ribbons that fold and
drift, with fine vertical rays, green low down fading to violet at the top and a pink hem along the
lower edge. The stars show through it.
- **Night:** at full strength.
- **Dusk:** faint, coming through above the sunset glow, and stronger as the sun goes down.
- **Snow:** a little softer, and it shows through gaps in the cloud.
- **Rain:** none.

On a clear night it tints the ambient light a little green, so the snow and the cars pick it up.

![Northern lights](docs/5d1/northern-lights.jpg)

### Real police cars
The police cruisers and unmarked cars are now two real cars, each in its own patrol livery, with a working light bar (red on
the left, blue on the right), headlights, tail lights and spinning wheels:
- **Dodge Charger SRT Police:** the marked sedan, and also the unmarked car (dark paint, no
  livery).
- **2013 Dodge SRT Viper GTS Patrol:** the fast interceptor.

Both pick up snow on the roof and bonnet like your car does. Far away they switch to a lighter
model. The rammer is still the police pickup. The old box-built cruisers are only used if the car
pack is missing.

![Police cars](docs/5d1/police-cars.jpg)

### Air One is a Eurocopter EC135
The police helicopter is now a Eurocopter EC135 in POLITIA livery. Its main rotor and its fenestron
tail fan spin, and it keeps the searchlight, the flashing lights and the downwash it had before.

![EC135](docs/5d1/ec135-air-one.jpg)

### Pagoda-roof houses in the village
About half of the single-storey houses in Hanagiri village are now the pagoda-roof house you sent
(China_HOUSE_beta). Each one stands on a stone footing that levels it on the slope. Its roof
collects snow in the Snow weather. All the houses are drawn together in one batch per part
(8 parts, about 12.5k triangles a house), so they cost very little.

![Pagoda houses](docs/5d1/china-houses.jpg)

### Credits
- The Charger (CC-BY-NC-4.0, temich), the Viper (CC-BY-NC-SA-4.0, Ddiaz Design) and the EC135
  (CC-BY-4.0, solid3DDD) are credited in About.
- **The house:** its original creator and licence are not in the file. It is listed in About as
  "to be confirmed" until you send the source link.
- Both police cars are NC licences, so the game stays non-commercial.

### Tests
- `npm run test:physics` passes 69/69.
- Both online tests pass. The Hanagiri test had put Air One into the air with no fuel, so it went
  home straight away; the test now fuels it first.
- The HUD check passes.

## New in Phase 5D: snow on the car, sakura tunnels, real snow banks and black ice

### Snow that settles on the car
In the Snow weather, snow now settles on every car, the police cars included. It covers the
bonnet, roof, wing, rear deck and the tops of the wings, and builds up the longer and harder it
snows. A race in the snow starts with the cars already dusted, because they waited on the grid.
Driving into the snowfall packs snow onto the nose, slush from the tyres streaks the sills, and at
speed the wind takes a little back off. Snow only lies on panels flat enough to hold it: the doors
stay clean, the windscreen stays clear, and the roof glass gets covered. The layer is drawn on the
car's own paint, carbon, trim and glass, so the car keeps its exact shape. Out of the snow there is none.

![Snow on the car](docs/5d/snow-on-car.jpg)

### Sakura tunnels at dusk
In three stretches of the lap, big old cherry trees (10–14 m) line both sides of the road and lean
in over it, like a cherry-blossom avenue:
- out of the village (km 0.3–0.8);
- along the valley floor (km 8.5–9.0);
- on the run back into the village (km 9.5–10).

Petals carpet the road there. They lie thick along the edges and the shoulders, more thinly across
the lanes, and are swept almost clear in the wheel tracks. In the rain they look wet. Petals drift
down round the camera as you drive through, and a few fall in the village too. In the Snow weather
the same trees stand bare with snow along their limbs.

![Sakura tunnels](docs/5d/sakura-tunnels.jpg)
![The tunnels in winter](docs/5d/sakura-winter.jpg)

### Snow banks you can't drive through, and black ice that really slides
- **Snow banks:** the ploughed bank along the edge of the paving is now solid and soft. The wheels
  climb it (up to 42 cm), and it drags the car down hard and throws up a wall of powder. Running wide
  onto it at 70 km/h on a light throttle, the car is doing 72 km/h 1.6 s later. On a dry road it is
  doing 93 km/h, and it gets 0.8 m less far off the road in the snow. The bank you see is the bank
  the tyres climb.
- **Black ice:** the dark, glossy patches where the snow has worn thin now cost grip. On them a tyre
  has 0.40 of its dry grip, against 0.96 on thin snow next to them. The patches come from one noise
  pattern, worked out the same way on the GPU and in the physics, so you slide exactly where you
  see ice: 5,055 of 5,055 test points agree. Blown snow across the road (the drifts up on the pass)
  now lowers the grip as well, where before it was only drawn.

![Banks, ice and snowfall](docs/5d/banks-ice-snowfall.jpg)

### Better snowfall
Flakes now come in different sizes. Each one spirals a little as it falls, a few catch the light
and sparkle, and the ones right in front of the lens are big, soft and out of focus. There are
also more flakes: 13,000 at Ultra.

### Roadside hardware, rebuilt
These were the last pieces still made of plain boxes:
- **Start gantry:** two lattice towers and a box-truss beam of steel tube, on concrete feet.
- **Street lamps:** a tapered octagonal column on a stepped base, a swept bracket arm, and a shallow
  "cobra head" lamp with a glowing lens underneath.
- **Guard rails:** a real W-beam profile with two ridges facing the road, in mottled galvanised steel,
  on C-section posts with spacer blocks.
- **Chevron boards:** a sign blank with a folded aluminium back, on round galvanised posts.

![Roadside](docs/5d/roadside.jpg)

### The bank picture, redone
The 5C picture of a car against a steep bank was taken too late: the car had already climbed out of
view. The new one is a sequence of frames: full throttle at the foot of a 45° bank, then the same car
1, 2 and 3.5 s later, still at the foot.

![Into a 45° bank](docs/5d/bank.jpg)

### Performance
- The cherry tree is still the heaviest model, and the tunnels are full of it. Its 3D model now
  gives way to a flat card at 88 m (it was 125 m).
- With the tunnels in place, the counts are in the same range as 5C (all passes, headless Chrome):
  - village: 2.57M triangles;
  - first tunnel: 2.44M;
  - valley tunnel: 2.12M.
- The snow on the cars is a few shader instructions on the car pixels only, and the petal carpet
  is one draw.
- **The RTX 3050 frame rate still needs your F4 run on Hanagiri.**

### Tests
`npm run test:physics` passes 69/69, including two new tests:
- **5D: snow banks hold a car:** 11 runs off a straight at 70 km/h, 12° wide. They end at 72 km/h
  in the snow against 93 km/h on a dry road, and 0.8 m less far out.
- **5D: black ice is slippery:** 197 points on ice have 0.40 of dry grip, against 0.96 on thin snow.
  The ice the tyres feel matches the ice drawn on the road at every test point.

The trailer pieces (`tools/trailer/`) record real in-game footage frame by frame: a fixed clock,
the player's car on autopilot, cinematic cameras, and the lightning on cue.

## Coming next: phases to make it more real

| Phase | What it adds |
|---|---|
| 5E: Cutscenes and the intro | The trailer as a skippable intro (once you approve it), and live in-engine cutscenes: a flyover of the lap before the start, the police arriving, a replay at the finish. Same camera system as the trailer; no video files. |
| 5F: Lighting | Light that bounces off the ground onto the cars (a light probe grid along the lap), soft shadows that blur with distance, the headlights lighting up falling snow and rain, and volumetric light shafts through the sakura canopies. |
| 5G: Surfaces | Wet roads that dry in a racing line, puddles that ripple, tyre marks that stay in the snow lap after lap, snow that piles up on the road and gets cleared in the wheel tracks during a race, and frost on the glass at night. |
| 5H: Cars that get dirty and damaged | Mud and slush that build up low on the body, a soft dent model, and panels that rattle loose. The paint gets duller with dirt and comes clean in the rain. |
| 5I: Sound realism | Engine sound recorded from both sides of the car (exhaust and intake), tyre sounds that change with the surface (snow crunch, wet hiss, ice), wind noise and echo in the tunnel and cuttings. |
| 5J: Living world | Traffic on the road, birds that scatter, smoke from the chimneys drifting with the wind, people at the shrine, and wildlife on the mountain. |
| 6: Graphics engine | A move to WebGPU for many more trees and grass blades on the same GPU, temporal upscaling, and screen-space reflections on the wet road. |

## New in Phase 5C: Hanagiri Winter

### Fixed first: the start and the wheels
- **No more bumpy start.** On Hanagiri the grid is on a slope. Each car was put down level at the
  centre's height, and each wheel's "last ground height" was the centre's too, so on the first step
  the ground under every wheel seemed to jump by several centimetres in 1/120 s and the dampers
  kicked (up to 4 m/s). A car is now set down on the plane through its four wheels, on its springs.
  The engines revving on the lights no longer rock the bodies either. Every car's body moves less
  than 1 mm through the countdown, on both maps, and after a restart, a recovery and for friends online.
- **No more driving up walls.** Before, a car could drive 33 m up a near-vertical bank from
  walking pace and 110 m at 90 km/h: the suspension only ever pushed the car straight up, never back.
  Now:
  - the bump stops push along the ground's slope, taking the speed into it away;
  - steep ground that reaches the bodywork is a wall;
  - grip fades from about 32° and is nearly gone by 45°;
  - the slope push uses the real spring load.

  From walking pace a car gets under 1 m up a 45° face and slides back. At 90 km/h, momentum still
  carries it up to about 9 m before it slides back (physically fair, and the test allows 10 m).
  Gentle grass banks (15–25°) still drive.
- **Wheels that stay on the car.** The whole car is now drawn in a frame tilted with the ground under
  its four wheels (`src/vehicle/wheelPose.ts`). Before, the body leant over by up to 46° on a bank
  while the wheels stood upright outside it. Now the wheels only move within their suspension travel
  under the body. Friends' cars online sit on the slope too.
- **Tyres.**
  - Grip is load-sensitive: piling weight onto one axle gains it less grip than the other loses.
  - Tyres warm up with speed and sliding, and cool in rain and snow (cold tyres hold up to 3.5% less).
  - Off the road the tyres sink in a little and the ground is lumpy, so the body moves more, and they
    tear up clods of earth and grass.
  - Rain and snow grip from 5B are unchanged.
- **Realistic wheels** on the built-in car (every rival without an imported model):
  - a rounded tyre with a tread band, raised sidewall lettering ("APEX TRACTION", our own brand) and
    a bulge where it meets the road;
  - deep rims with split spokes, five lug bolts and a centre-lock nut;
  - slotted discs on a hat, with curved calipers behind the axle;
  - discs that glow orange after hard braking and cool down over a few seconds;
  - spokes that blur at speed instead of strobing;
  - tyres that look wet and glossy in the rain, muddy after the grass and crusted in the Snow weather.

### Hanagiri, place by place (in every weather)
| | Lap km | What's there |
|---|---|---|
| Village | 0–1.2, 9.4–10.1 | Timber-and-plaster houses on stone footings, deep tiled roofs on rafters, paper windows, chimneys with smoke, a stream under a stone bridge, a cherry avenue up to the torii |
| Forest climb | 1.2–3.3 | The only enclosed stretch: a dense spruce corridor (~21 trees per 100 m each side) |
| Switchbacks | 3.3–5.2 | Open slopes, scattered trees, snow fences, avalanche marker poles, an avalanche gallery over a hairpin exit |
| High pass | 5.2–6.6 | Above the tree line, no spectators; a lay-by with a log hut, the pass sign ("Hanagiri Pass 1,163 m", our design) and a parked snow plough; the shrine reworked (dark timber, verdigris copper roof, stone steps, sacred rope) with a half-buried stone torii and prayer stones |
| Cliff descent | 6.6–8.2 | The road cut along a dark rock face up to 60 m high, a rock shelter, a waterfall (half frozen; solid ice in snow) |
| Valley sweepers | 8.2–9.4 | Open valley, isolated spruces, a few lamps, and a giant mountain face straight ahead |

- **Trees:** real models from two packs (see Credits):
  - spruces in two sizes, young spruces, bare birches and cherry trees, mixed at random by zone;
  - each one varied in size, lean, colour and snow load;
  - they sway in the wind (harder on the pass), and they shake and drop snow or blossom when a car
    brushes past;
  - trunks within 40 m of the road are solid;
  - near the camera they are 3D; further out they are cards baked from the same models.
- **Mountains:**
  - the flat painted ring is gone: eleven real 3D peaks (600–1,050 m) stand 2–3 km out, with a
    1,480 m giant face over the valley;
  - each peak has rock strata, snow by slope and aspect (more on the north faces, scoured off the
    steep ridges), aerial haze and cloud caps.
- **Terrain:**
  - steep faces shed their snow and show rock;
  - snow lies more on the north faces;
  - grass looks frozen in the snow;
  - fresh snow glints;
  - the grass no longer tiles in the distance.
- **Landmarks** all have real proportions and textures (our own canvas art): tiles, cedar boards,
  lime plaster, dressed stone, copper, board-marked concrete. Torii have tapered posts and a curved
  lintel. Stone lanterns are proper tōrō.
- **Street lamps by zone:**
  - the village is lit, with some lamps in the forest and on the cliff and few in the valley;
  - on the open slopes they stand only at the hairpins;
  - on the pass there are none.
- **New pursuit hiding spots:** a forest track, inside the avalanche gallery, and under the rock shelter.

### The Snow weather is the winter (Rain stays exactly as it was)
Clear, Cloudy and Rain keep Hanagiri's look: cherry blossom low down, snow only on the high ground.
The Rain effects themselves are untouched: the streaks, the glowing drops, the lens drops, spray,
puddles, reflections, lightning and changing showers. In the Snow weather:
- Snow lies everywhere: snow-laden spruces, frosted birches, bare cherry trees with snow along their
  limbs, snow on every roof, icicles on the eaves, plough banks along the road (higher in the
  forest and at the pass), drifts half-burying the snow fences, cornices on the ridges, the stream
  frozen, the waterfall solid ice.
- On the road, the 5B snow map gets tongues of snow blown across the lanes (most on the exposed
  high ground) and glossy black-ice patches where it has worn thin (these are visual only).
  Every tyre leaves a track in the snow, and cars throw up powder.
- **Light:**
  - dusk is a low golden sun under the cloud deck, with light shafts through the forest;
  - as the snowfall thickens (it comes and goes over a race, like the rain, and syncs online) it
    turns into a flat white overcast;
  - night is a blue hour with the village glowing warm;
  - spindrift blows across the high pass.
- Cars and the road reflect a real winter sky (the sky pano), and the forest climb sees a distant
  tree line.
- Switching weather between races switches the whole look, with nothing left over.
- The Proving Grounds keeps its 5B Snow look and is otherwise unchanged.

### Performance
F4 on Hanagiri now tours every zone, in heavy night rain and then in snow. For each zone it gives
the frame rate, 1% low, GPU time, triangles and draw calls; the result goes to the clipboard and
the F3 overlay. (Before, the F4 camera flew at a fixed 6 m, which was inside the mountain.)
Measured in headless Chrome (software GPU, so only the counts are meaningful):

| Zone | Triangles (rain / snow) | Draw calls (rain / snow) |
|---|---|---|
| Village | 2.29M / 2.34M | 329 / 257 |
| Forest climb | 1.06M / 1.46M | 186 / 192 |
| Switchbacks | 2.26M / 2.65M | 292 / 297 |
| High pass | 1.76M / 2.22M | 220 / 228 |
| Cliff descent | 1.27M / 1.66M | 178 / 184 |
| Valley sweepers | 1.79M / 2.33M | 635 / 672 |

These counts include the shadow and reflection passes. The cherry trees are the heaviest models
(7,000 triangles each), so they are drawn in 3D only within about 125 m of the camera, and their
blossom casts no shadow. **The frame rate on an RTX 3050 still has to be measured there:** press F4 in
a Hanagiri race.

### Before and after (`docs/5c/`)
![Village, clear](docs/5c/1-village-clear.jpg)
![Forest, snow](docs/5c/2-forest-snow.jpg)
![Switchbacks, snow](docs/5c/3-switchbacks-snow.jpg)
![High pass, snow](docs/5c/4-high-pass-snow.jpg)
![Cliff, snow](docs/5c/5-cliff-snow.jpg)
![Valley, clear](docs/5c/6-valley-clear.jpg)
![Village, rain at night](docs/5c/1-village-rain-night.jpg)
![Wheel close-up](docs/5c/7-wheel-close-up.jpg)
![Into a steep bank](docs/5c/8-car-against-a-bank.jpg)

Every zone in Clear, Rain at night and Snow is in `docs/5c/` (made with `tools/compare5c.py`).

## Credits
Third-party art in the game, word for word from each pack's licence (also in Settings → About):
- Hanagiri spruces and bare birches: This work is based on "Snow Pine Tree and Bush Pack LOWPOLY"
  (https://sketchfab.com/3d-models/snow-pine-tree-and-bush-pack-lowpoly-7afc4ca23dd84adea90dc0ba8506c500)
  by EFX (https://sketchfab.com/evan4129) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)
- Hanagiri cherry trees: This work is based on "Sakura Tree 01 - Low Poly Model"
  (https://sketchfab.com/3d-models/sakura-tree-01-low-poly-model-147ae7d0d332456a99ec6195e9b0cd4f)
  by Jogoss (https://sketchfab.com/thejogoss9) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)
- Snow-weather reflections and tree line: This work is based on "Sky Pano - Winter Forest"
  (https://sketchfab.com/3d-models/sky-pano-winter-forest-b42c27358ab04e8885ffb2ecf69c352c)
  by MozillaHubs (https://sketchfab.com/mozillareality) licensed under CC-BY-NC-SA-4.0
  (http://creativecommons.org/licenses/by-nc-sa/4.0/)

The sky pano is non-commercial (and share-alike for edited versions). While it is in the game,
Apex Pursuit must stay non-commercial. Each pack is in its own folder under `assets/` with its
`license.txt`. `tools/pack-assets.py` turns the original zips into what the game bundles: the
textures are shrunk to WebP, and the 38 MB trunk normal map becomes 512².

## New in Phase 5B.1: race length on Hanagiri, and online play there

- **1, 2 or 3 laps on Hanagiri Pass.** A lap there is 10 km, so the circuit's 3/5/8 choices were too
  long. The event card and the online lobby now offer 1, 2 or 3 laps there; 2 is the default. The
  Proving Grounds still offers 3, 5 or 8.
- **Police come in sooner on the long lap.** In a Pursuit race on Hanagiri, speed cameras and work
  zones go live a quarter of the way round lap 1. The police join **halfway round lap 1** in a 1- or
  2-lap race, or **at the start of lap 2** in a 3-lap race. The event card and the HUD say when. The
  Proving Grounds keeps its timing: lap 2 of 3, lap 3 of 5, lap 4 of 8.
- **Online on Hanagiri is tested.** The online test now runs on either map (`VENUE=hanagiri-pass
  python3 tools/nettest.py`). On Hanagiri with 2 laps, everything passes:
  - the lobby, and the host's laps and weather reaching everyone;
  - the guests racing and seeing the police and Air One;
  - a laggy friend, a friend dropping out, a friend joining mid-race.
- **Fix:** when Air One broke off near the Hanagiri village, it vanished in mid-air instead of
  flying away, because it was removed at a fixed 900 m from the middle of the map. That distance now
  scales with the map (unchanged on the Proving Grounds).

![Hanagiri laps and police timing](docs/5b1/hanagiri-laps-and-police.jpg)

## New in Phase 5B: sprints, touge battles, snow grip and a smoother ride

- **Sprint.** A point-to-point race on Hanagiri Pass with the full field, from a START gantry to
  a FINISH gantry. You pick the route on the event card:
  - **Uphill:** 6.0 km from the village to the summit shrine;
  - **Downhill:** 4.1 km from the shrine back down to the village.

  The HUD shows the distance still to go instead of the lap count.
- **Touge 1v1.** You against one rival on a route, in rounds, and the roles swap each round.
  - The **leader** wins a round by pulling more than 150 m clear, or by crossing the line 1.5 s or
    more ahead.
  - The **chaser** wins by getting past and staying ahead for 2 s.
  - A chaser still on the leader's bumper at the line makes the round a **draw**.
  - Going off the road (an automatic reset) loses the round.

  Two rounds are run, then sudden death if it's level. The HUD shows the round and whether you
  lead or chase. The results show the score and what happened in each round.
- **The bumps and the "tyre imbalance" are fixed.** Four things caused them:
  - **The suspension's bump stops.** They worked against the road as if it stood still. On a
    steep descent the road falls away at several metres a second, so a wheel touching its stop
    had all of that cancelled at one corner. That threw the car up with a pitch and roll kick.
    It happened most to the GT3 RS, whose rear squats onto its stops under power and downforce.
  - **Small steps in the road surface** where the road height was looked up between two points of
    the track, worst round the hairpins.
  - **Crests that were too sharp.** The road's height profile is now eased into smooth vertical
    curves.
  - **The paved shoulder gripped like run-off.** A car with two wheels on it pulled to one side.
    It now grips like the road.

  On a full lap with the GT3 RS, the wheel-load spikes went from about 3,000 to 0. The peak vertical
  acceleration went from 1,600 to 4 m/s².
- **Handling in the rain.** The speed-sensitive steering lock now follows the grip the front
  tyres actually have. Full lock in the wet asks for what the tyres can give, instead of washing
  the nose wide. Standing water (the puddles you can see) makes the tyres aquaplane a little at
  speed.
- **Snow you can feel.** In the Snow weather, snow lies on the road:
  - packed in places, with two darker wheel tracks worn into each lane;
  - cleaner stretches and drifted patches;
  - banks along the edges, and the mountain road's shoulders snowed over.

  The tyres read the same map the road is drawn from. Packed snow has about half the grip, the
  wheel tracks are close to wet tarmac, and snowy grass and gravel are slippery too. The AI slows
  down for it.

  A GT3 RS lap takes 299 s dry, 330 s wet and 388 s in snow.
- **Checks:** the physics tests now cover the road surface, the ride dry, wet and in snow, the
  road snow and puddles, both sprints and a full touge match (62 checks).

| | |
|---|---|
| ![Touge on the event card](docs/5b/event-card-touge.jpg) | ![Touge start](docs/5b/touge-start.jpg) |
| ![Summit start gantry](docs/5b/summit-start-gantry.jpg) | ![Snow on the road](docs/5b/snow-road-wheel-tracks.jpg) |
| ![Snow at the summit](docs/5b/snow-summit-road.jpg) | |

**Not in this phase:**
- Sprints and touge are offline only. Online races stay circuit or pursuit.
- The frame rate on a real RTX 3050 still needs measuring on your PC: start a race on Hanagiri
  Pass and press **F4**. The result is copied to the clipboard, and it now names the venue.

## New in Phase 5A: Hanagiri Pass, a 10 km mountain lap

There's a second venue: **Hanagiri Pass**, a mountain road you lap. Pick it under **Venue** on
the event card. The Proving Grounds is still the default. The layout came from a mountain-road map
and was joined into one closed lap using almost every road in it, plus two new link roads. The
lap is **10.11 km long**, about three times the Proving Grounds circuit, and climbs 163 m. Only the
shape of the land and roads came from the map: everything you see is drawn by the game, so none of
its textures, banners or logos are included.

![Layout](docs/5a/layout-map.jpg)

- **The lap.**
  - It starts in a village on the valley floor, then climbs a long straight to four switchback
    hairpins.
  - It runs along the summit ridge past a shrine, about 160 m above the start.
  - It drops down the far side through fast esses and sweeps round the east valley, then comes back
    along the village straight.
  - Grades go up to about 15 %. The tightest hairpin has a 25 m radius.
  - Cars feel the slopes: gravity pulls them downhill, and the AI brakes earlier going downhill and
    lifts over crests.
- **The look.**
  - The terrain is a real height field (4 m detail, about 3 × 3 km) with three levels of detail.
  - One GPU shader paints it with grass, cliffs (rock textured from three sides, so it doesn't
    stretch) and snow. Snow lies above the snow line and on flatter ground.
  - Cherry petals drift down on the valley floor and gather on the ground.
  - A paved shoulder runs both sides of the road, with white edge lines and a dashed yellow centre
    line.
  - Steel guard rails with reflectors line the drops. Rock faces line the cuttings. Chevron boards
    stand round the hairpins and red-and-white snow poles up high.
  - Vermilion torii span the road, and stone lanterns line the summit approach (they light up at
    night).
  - Village houses have deep tiled roofs and paper windows that glow at night.
  - Spectators at the village and the summit jump up as the cars pass.
  - Mist lies in the low valleys, and far snow-capped ranges surround the whole valley.
  - Cherry trees, pines and cypresses grow along the road, all moving in the wind. Up close they
    are 3D, and further out they are image cards. Forests cover the hillsides.
- **Weather.** Clear, cloudy, rain (with lightning and wet-road reflections) and a new **Snow**
  weather. In Snow, flakes fall around the camera, snow covers the land, the light goes flat and
  white, and the road is damp. It works at dusk, at night and dusk-to-night, on either venue.
- **Everything works the same as on the Proving Grounds.**
  - Circuit races, free run and the Pursuit: police, roadblocks, spike strips, speed cameras, work
    zones, breakers, Air One, the bounty and the search all work here.
  - The AI's racing line, the minimap, the lap timer and ghost, recovery and online play also work.
    Online, everyone loads the host's venue.
  - Pursuit distances are 1.4× longer on this bigger map (reinforcements, roadblocks, the search
    circle).
  - A hill between you and the police hides you. Air One flies a set height above the land and
    can't see through ridges.
  - New hiding spots: the village car park and behind the shrine.
- **Performance.** The 3D trees are grouped in 220 m blocks, and only the blocks near the camera
  are drawn. On High, a frame drew about 1.5 M triangles in about 550 draw calls (all passes
  together), compared with 7.3 M before this change.

| | |
|---|---|
| ![Village start at dusk](docs/5a/village-start-dusk.jpg) | ![Summit shrine and torii](docs/5a/summit-shrine-torii.jpg) |
| ![Hairpins and snow poles](docs/5a/hairpins-snow-poles.jpg) | ![Snow weather](docs/5a/snow-weather.jpg) |
| ![Night in the village](docs/5a/night-village.jpg) | ![Rain at night](docs/5a/rain-night-reflections.jpg) |
| ![Venue picker](docs/5a/event-card-venue-picker.jpg) | |

How the map data was made: [`tools/hanagiri/README.md`](tools/hanagiri/README.md).

**Not in this phase:** point-to-point **sprint** and **touge** (one-on-one) races. The race logic is
still laps only, so Hanagiri runs as a 10 km lap. The frame rate on a real RTX 3050 hasn't been
measured yet: the pictures and numbers come from a software renderer.

## New in Phase 4.6: the 911 GT3 RS, as the real thing

The game now ships with a car pack: a Porsche 911 GT3 RS (992) in five factory colours, next to the
Phantom X1. It's in `play/cars/`, so friends who download the game or join your link get it too.
- **Its real numbers.** The engine, gearbox, weight and aero come from the car's published data:
  - a 9,000 rpm flat six with its torque peak at 6,300 rpm;
  - seven close PDK-style ratios and 1,450 kg;
  - downforce that builds to about 860 kg at 285 km/h.

  On the game's test straight it does 0-100 km/h in 3.1 s (official 3.2), 0-160 in 6.8 s (6.9) and 0-200 in
  10.6 s (10.6). It tops out at 296 km/h in seventh (296), runs 80-120 km/h in 1.8 s (1.8) and stops from
  200 km/h in 98 m (97 m in a magazine test). It has less power than the Phantom X1, a fictional hypercar,
  but it carries more speed through fast corners.
- **Its own sound.** A new engine voice for a naturally aspirated flat six:
  - a waveform built from the boxer's firing orders, for its metallic rasp;
  - an induction howl that opens up past 6,000 rpm;
  - crackle on the overrun and on downshifts, and no turbo whoosh.

  The rev dial, shift lights and controller rumble follow its 9,000 rpm redline.
- **Factory colours.** RS white, Arctic Grey and Jet Black on black wheels, Shark Blue and Guards Red,
  plus every garage colour.
- **Rivals drive it too.** With the pack loaded, every other AI rival takes a GT3 RS with the car's own
  physics, so they're slower on the straights and quicker in the fast corners. Online, the host tells
  everyone which car each rival drives.
- **Lighter at a distance.** A middle-distance copy has about 65,000 triangles, against 240,000 for the
  full model. Rivals only show the full model when they're right beside you, and far-away cars use
  about 28,000.
- **Cameras.** The hood and bumper cameras sit on the GT3 RS's own lid and nose. The car-select picture
  frames each car by its own size.

| | |
|---|---|
| ![Car select](docs/4.6/car-select.jpg) | ![Dusk](docs/4.6/dusk-rear.jpg) |
| ![Cockpit](docs/4.6/cockpit.jpg) | ![Night brake lights](docs/4.6/night-brake-lights.jpg) |
| ![Jet Black rival](docs/4.6/jet-black-rival.jpg) | ![Hood camera](docs/4.6/hood-camera.jpg) |

## New in Phase 4.5: real cars from car packs

You can now race a real 3D car model next to the Phantom X1. It gets its own handling, works in
the garage and in every camera, and shows up online.
- **Car packs.** A `cars/` folder next to the game page, the same idea as a music pack.
  `tools/car-import` turns a model (`.blend`, `.fbx` or `.obj`) into a pack entry. Blender
  cleans it up headless, a meshopt and WebP pass shrinks it (about 25 MB down to 1.5 MB), and the
  game loads it even from a double-clicked file. The steps are in
  [tools/car-import/README.md](tools/car-import/README.md).
- **Car select.** Each car in a pack adds its editions to the carousel, with a studio picture,
  the maker's name and stat bars worked out from its handling. The garage paint, finish, rims,
  callipers and underglow all work on it.
- **Its own handling.** A pack sets multipliers on the house car: power, drag, downforce, grip,
  weight, yaw inertia and rev limit. Each edition can tune on top of that. (A track car with
  less power and a big wing tops out around 300 km/h, but carries much more speed through the
  fast corners.)
- **The game's own materials.** Each part of the model is sorted into one of 24 slots, and
  each slot gets the game's material:
  - paint with flake, clear-coat peel and rain beads;
  - tinted glass you can see the cabin through;
  - carbon, chrome, rubber and grilles;
  - lamps that light up when you brake;
  - a steering wheel that turns with yours.
- **Every camera.** The cockpit camera sits in the model's own driver's seat, with its real
  dash. Far-away copies use about 10 % of the triangles.
- **Online.** Your edition now goes over the network by name. Friends who have the same pack
  see your car. Friends without it see a Phantom X1 in your colours. Your physics stays your
  own either way. (Since 4.6 the relay hands the game's pack to friends on the link; turn that off
  with `npm run host -- --no-share-cars`.)
- In 4.5 car packs stayed out of git. Since 4.6 the game's pack ships in `play/cars/`; only the
  converted `.glb` files and source models stay out.

## New in Phase 4G.3: thunder that matches the lightning

The lightning itself is unchanged. The thunder is rebuilt around it:
- **On time.** It starts with the flash: a sharp crack on every flash of the bolt (a strike
  flickers two to four times), the deep boom a breath after the first, then the rumble. It used
  to come 1.5 to 6 s late, so it never matched what you saw.
- **One thunder per strike.** It used to be several separate swells, which sounded like a new
  thunder every second or two. Now it's one boom settling into one long rolling rumble that
  fades out in 5 to 7 seconds, with a new one only when lightning strikes again.
- **Real bass.** Made from proper sound samples (three rumbles, three cracks, built once when
  it starts to rain): a falling 65→36 Hz thump you feel, brown-noise rumble with a bass lift,
  and enough 100–400 Hz to come through laptop speakers too. Close strikes crack hard; far
  ones are quieter and duller.
- **The controller shakes with it.** A hard kick on every flash, then both motors follow the
  thunder's own loudness, boom and rumble, at the same moments as the sound. The strength
  goes with how close the strike is (and your Vibration strength setting).
- **Not in the menus.** Thunder and its rumble only play during a race; the lightning still
  shows behind the menus.

## New in Phase 4G.2: friends hear the host's music, thunder you can hear, sharper edges

**Online: everyone hears the host's music.** When you host, the track you're playing is shared
with your friends (just its name and where it is: about 40 bytes per update, no audio is sent).
A friend who has the same song in their music plays it in time with you, from their own copy
(matched by title and artist, so their file can have a different name). A friend who doesn't
have it hears no music and sees what you're playing ("not in your music"), so they can add it.
While you host, their skip and play buttons wait (the host picks the music). Settings → Online
music: *Everyone hears the host's* (default) or *Everyone plays their own*. If the host has no
music, or picks *Everyone plays their own*, each friend plays their own as before. Tested with
three players (`tools/musictest.py`): a friend with the song stays within 0.1 s of the host.

**Thunder you can hear.** It was there, but nearly all of it was deep rumble below 150 Hz,
which laptop speakers, phones and most headphones can't play, under the engine and the rain.
Now it's a tearing crack when the strike is close, then rolling booms in the 100–700 Hz range
that come back two or three times, with the deep rumble underneath, about 9 dB louder. Far
strikes sound duller (the air soaks up the high notes), and strikes are a little closer, so
the thunder comes 1.5 to 6 seconds after the flash.

**A cheaper sky.** The sky is now drawn after the scenery, so its shader only runs where the
sky actually shows (in a normal race view, hills, stands and cars cover much of the screen),
and its broad shapes use cheaper noise. About two-thirds less work for the same look.

**Smoother edges: TAA.** Settings → Edge smoothing → TAA (Medium and up). The camera shifts by a
fraction of a pixel every frame, and each pixel blends with where it was last frame (found from
the depth and the camera, with cars moved by their own motion); last frame's colour is held
inside this frame's local colour range so moving things don't leave trails. It smooths what
MSAA can't: the wire in the catch fences, thin lines, shimmering highlights. The default stays
MSAA (Medium: SMAA), which is a little sharper.

**Car paint and glass.**
- The clear coat now has a gentle *orange peel* ripple, like real paint, so reflections aren't
  a perfect mirror.
- *Pearl* paint shifts colour with the angle (iridescence).
- Glass is smoked green-blue with a true glass reflection.
- **In the rain, water beads on the paint and glass**: little domes that bend the reflections,
  coming and going with how wet the track is.

**The trackside, close up.**
- **Concrete barriers** are 16 m of hand-worn panels: black tyre rubber where cars have
  scraped along, chipped paint, rain streaks from the top, grime at the foot, dark joints.
- **Tyre walls** are real tyres, hollow in the middle with a grooved face, stacked a little
  unevenly.
- **Braking boards** (150, 100, 50) on the run up to every corner after a straight.

Pictures in `docs/4g2/`.

## New in Phase 4G: the sky

One new sky for every weather and time of day, drawn by a single shader (`src/world/SkyDome.ts`).

- **Sunsets.** At dusk the sun sits low and big over the hills, the sky runs from deep blue
  overhead to orange at the horizon, and the clouds are lit gold on the sun side and purple
  underneath. Cars, paint and wet roads pick it up through the reflections.
- **Clouds that move.** They drift on the wind and are lit by the sun or the moon, with bright
  edges facing it. A clear night has a few; a cloudy night has big banks with gaps where the
  stars and moon show through; rain is one heavy deck.
- **Night sky.** A dense star field (several layers, twinkling, warmer and cooler stars) with the
  Milky Way band and its dust lanes, fading towards the horizon. A crescent moon with a halo.
- **Shooting stars** on clear nights, every few seconds, and now and then a shower of several
  streaking together. Settings → Shooting stars.
- **Lightning in the rain.** Forked bolts far off over the hills, the clouds round them lighting
  up, the whole circuit flashing for a moment, and the thunder arriving later the further away
  it struck (sound covers about 340 m a second): a crack when it's close, then a rolling rumble.
  It comes more often the harder it rains. **Settings → Lightning: On, Soft (gentler flashes)
  or Off**, for anyone who'd rather not have flashing.
- **Crows.** The birds are now black crows that row and glide, and at dusk a long loose line of
  them flies home across the setting sun.
- **Lens dirt.** Smudges and specks on the lens light up round bright lights: the sun, the
  floodlights, lightning, the searchlight. Settings → Lens fringe and dirt.

Online, each player sees their own shooting stars and lightning (they are scenery, not shared).
Pictures in `docs/4g/`: `sunset-chase.jpg`, `sunset-crows.jpg`, `sunset-sky.jpg`, `milky-way.jpg`,
`meteor-shower.jpg`, `cloudy-night-moon.jpg`, `lightning.jpg`.

## New in Phase 4F.1: realism pass on the 4F leftovers

**Real searchlight shadows (High and Ultra).** Cars, police and roadblocks in Air One's light now
cast real shadows in the shape of the car, and the cars shade themselves too. It costs about
0.3 ms a frame: the shadow is drawn with only what's near the beam, never the whole map. Medium
keeps the painted shadow.

**No more white haze on Medium.** The haze was the painted floodlight pool brightening your own
headlights about six times over, which the bloom then spread across the screen. The pool now
draws before the car light cards and is gentler, and Medium gets one real floodlight too (the
tower nearest you), so cars under it are lit on Medium as well.

**Air One looks right online.** A guest used to see the helicopter jump to each new update
(20 a second, a few metres at a time). It now glides between them. In a real two-player test
race the guest saw it within 3.5 m of where the host had it, 95% of the time, and moving as
smoothly as on the host's screen (`tools/airtest.py`).

**Air One sticks with one car.** With two players it used to swap between them every few
seconds, flying 100–200 m back and forth. It now stays on its car, and only moves to the other
one after the ground units have been on them for about 20 s (sooner if it has lost sight of its
own).

**Air One at night.** Its lights now show from far off, the way an aircraft's do: the red
beacon, the white strobe, red and green nav lights, and the red and blue flashers. Look up the
beam and the searchlight flares, blinding head-on.

**The "AIR ONE" tag** no longer sits on top of the race board or other HUD panels.

Pictures in `docs/4f1/`: `searchlight-real-shadow.jpg`, `floodlight-medium-fixed.jpg`,
`searchlight-glare.jpg`, `air-one-lights.jpg`, `online-guest-view.jpg`.

## New in Phase 4F: smarter police

**They work as a squad.** From Heat 2, the units round you take jobs: one gets out in front and
slows you down (a rolling block), one or two come alongside to box you in (and now and then try
a PIT), and a heavy pickup rams from behind. Dispatch calls the formation ("Unit four, get out in
front and slow them down. Six and seven, box them in."). Break out of a box at speed for a bounty.

**Roadblocks have a gap to aim for.** Two cruisers park either side of it; the minimap shows it as
a green dot and the warning tells you which side it's on ("the gap is on the left"). From Heat 4
the wider side is sawhorses instead of concrete: a second way through if you don't mind smashing
it (it slows you and raises the Heat). At Heat 5 the gap is tighter.

**Pursuit bounty.** Shown in the pursuit box and on the results, banked as Speed Points as you go:
- time in the chase (12 × Heat per second while they're on you)
- through a roadblock's gap without touching it: 800 × (Heat − 2)
- past a spike strip without a flat: 300 · a shock charge that missed you: 400
- broke out of a box: 500 · broke Air One's line of sight: 250
- evades and pursuit breakers, as before
A bust costs a quarter of the bounty you'd built up (on top of the fine).

**The search, and places to hide.** When nobody can see you, a red search circle grows on the
minimap round where they last saw you, the units slow to a search pace, and the hiding spots
light up in green: **the pit garages, the car park, and behind each grandstand**. Evade fills 60%
faster outside the circle and twice as fast in a hiding spot (both: 2.6×).

**From 4E's "not done" list:**
- **Searchlight shadows:** cars in Air One's light throw a soft shadow away from the helicopter.
- **Floodlights light the cars:** on High (1) and Ultra (2) the towers nearest you are real lights,
  so cars passing under them are lit, not just the road.
- **Smoke at night:** your headlights and the searchlight now light the smoke screens and tyre
  smoke, so they read as smoke instead of dark fog.
- **Floodlight pools fixed:** the painted pool under each tower now brightens what's beneath it
  instead of adding flat white, so the road stays tarmac and the grass stays green. A tower that
  has a real light on it drops its painted pool, so it isn't lit twice.
- **Searchlight on a low pass:** when Air One drops low, its light is held to its normal
  brightness, so the car under it isn't burned white.
- A picture of the gravel traps: `docs/4f/gravel.jpg`.

Pictures in `docs/4f/`: `gravel.jpg`, `searchlight-shadow.jpg`, `floodlight-high.jpg`,
`floodlight-medium.jpg`, `search-hud.jpg`.

## New in Phase 4E: Air One, a live police helicopter

**When it comes.** Settings → **Air support**: *From Heat 3* (new default), *From Heat 5* or
*Off*. It flies in from the horizon ("Air One on scene"), and a 2-second shot from the
helicopter shows it arriving (Settings → **Air One arrival shot** turns that off). After 80–105
s it runs low on fuel and leaves to refuel; it comes back later at a higher Heat. An evade sends
it away too.

**How it flies the chase.** It trails beside you, sits ahead of you facing you on the
straights, swings wide round the outside of corners, and now and then drops for a low pass
head-on over the cars. It noses down to speed up, banks into turns, flares to slow and wobbles
in the wind and rain. A height map keeps it clear of the stands, floodlight towers and trees.

**The new helicopter.** An original design (invented "AIR ONE · 07 / PROVING GROUNDS PATROL"
livery and crest, no real department or registration): black over white with a red pinstripe,
framed windows, sliding-door outline, engine fairing with twin exhausts, antennas, camera ball,
step bars on the skids, red/blue flashers, strobe, beacon, navigation and landing lights, and
rotors that blur into a lit disc without flicker.

**The searchlight** is a real moving light (Medium and up): it lights the road, the cars, the
barriers and the trees where it points, with a soft-edged beam you can see in rain, fog and at
night. On Low a soft pool on the ground stands in for the light.

**Hide from it.** It sees you within ~140 m (less in heavy rain) unless something is between
the helicopter and your car: a grandstand, the garages, a building, trees. The pursuit box
shows **Air One · Spotted** or **Hidden from it**, and a tag floats over the helicopter. While it
sees you, the Evade meter can't fill.

**What it drops** (Settings → **Air One drops** can turn them off and keep just the light).
Every drop shows a warning on the road (and the minimap) while it falls:
- **Smoke canisters** (from Heat 3): a grey or red cloud that pours over the road for ~10 s and
  hides the corner. Driving through rocks the camera and leaves smoke trailing off your car.
- **Spike strips** (from Heat 4): a red bar marks your lane. Hit it and you have a flat until the
  end of the lap (at least 6 s): less grip, less power, a lower top speed and sparks off the rim.
- **Shock charges** (from Heat 4, in twos and threes at Heat 5): a blinking red ring, then a bang,
  a flash, sparks and dust; a car inside the ring is shoved sideways, spun and slowed. The pilot
  never drops near police cars.
AI rivals ease off for smoke and steer round the markers.

**Rotor wash.** When it's low, rain blows outwards under it, spray and dust kick up off the road,
grass flattens and trees bend away, and smoke is pushed aside.

**Sound.** A deep blade thump you hear before you see it, a turbine whine up close, Doppler as
it passes, panned left and right; radio lines from the pilot.

**Online.** The host flies it (the host's Air support settings apply) and decides the drops;
everyone sees the same helicopter, smoke, spikes and bangs in the same places, and each player's
own car takes its own hits.

**Photo mode:** **V** (pad: Square) jumps to the **Air One view**, looking down from the helicopter.

**Proving Grounds fixes from 4D:**
- **Gravel traps drive like gravel:** less grip than grass and much more drag, the car twitches
  and bounces, stones spray and rattle off the floor, a dust trail, more rumble.
- **Floodlights light the track:** a broad pool of cool light under each tower at dusk and night.
- **Pause menu:** Back / Esc in the race pause menu went to the home screen after Settings had
  been opened from home. It now goes back to the race.

Pictures: `docs/4e/` (dusk chase, overhead, close-up, night rain searchlight, drop markers, a
floodlight pool).

**Not done in 4E** (both done in 4F): searchlight shadows, and floodlights lighting the cars.

## New in Phase 4D: background detail around the circuit, and venues

**The Proving Grounds, dressed** (`src/world/dressing/provingGrounds.ts`; placement data in
`src/world/venues.ts`). Pictures: `docs/4d/`.
- **Three grandstands** (start straight, right-hand hairpin, far corner) with stepped seating,
  roofs on columns, light strips under the roof edge, and a **crowd of about 2,700** drawn
  people (shirts, skin and hair vary per person). They **jump up and wave when cars pass**.
- **Pit garages lit from inside** (six invented teams), a door header, the control tower.
- **Marshal posts** at the six sharpest corners, with yellow flags.
- **Catch fences** behind the barriers and on the pit wall, **tyre walls** at the six sharpest
  apexes, **gravel traps** through the corners, **banners** on fences, stands and the pit wall
  (eight invented brands).
- **Flags in the wind** (start line, pit roof, grandstands, marshal posts); the wind picks up in rain.
- **Six floodlight towers** that light up at dusk and night.
- **A car park** behind the paddock with about 125 parked cars (you can bump into them).
- **Power lines** on lattice pylons across the hills behind the pits.
- **A town in the lowest valley**: thousands of window lights and a glow over it at night.
- **A highway** on the hills with moving traffic: headlights and tail lights at night.
- **Birds** circling over the circuit by day (not at night or in rain).

Cost: about +45 draw calls on High at the start grid (499 → 542 at dusk, 734 → 794 in night
rain). The small moving things (crowd, flags, birds, traffic, lights, wires, parked cars) are
drawn by the main camera only, not in the wet-road reflection or the mirrors. Low quality
thins the crowd and the town and drops the birds.

Not physical: the gravel traps look like gravel but behave like the grass under them (cars slow
down there anyway). The floodlights glow but don't cast extra light (that would cost too much).

**Venues.** A venue is now a definition (`VenueDef` in `src/world/venues.ts`): the circuit's
control points, its paved areas, and a facility builder (barriers, buildings, ramps, poles,
trees, pursuit features, 4D dressing data), plus a dressing builder registered in
`src/world/dressing/index.ts`. `WorldData` takes a venue; race logic doesn't know which one.
The event card has a **Venue** row: *Proving Grounds*, and *Hanagiri Pass*, shown as coming
in Phase 5. Choosing another venue reloads the game into it (`?venue=` in the address works too).
Online: everyone reports the venue they have loaded; only players on the host's venue go on the
grid, the rest wait and are told which venue to choose. (A venue is loaded before you can join,
so there is no loading race to wait for at the lights.)

## New in Phase 4D.1: your own music, built in

Spotify is gone. The game now plays **its own music files**, so nothing streams, nothing lags,
and nothing covers the menus.

**Where the music comes from**
- **A music pack next to the game**: a `music/` folder beside `ApexPursuit.html` (or beside
  `dist/index.html`). It holds `tracks.js` (the list), the audio files and the covers. Make one
  from any folder of MP3s:
  ```
  pip install mutagen
  python tools/music-pack.py "C:\Music\My racing mix"      (writes play/music/)
  ```
  The title, artist, album and cover art come from the files' own tags.
- **Music → Add music** (or **Add a folder**, or drop files on the window): any MP3, M4A, OGG,
  WAV or FLAC. These are kept in your browser, so it's a one-time step per browser.
  **Remove added** clears them again.

**Music packs are personal and never go into this repository** (`play/music/` is in
`.gitignore`). Songs belong to their artists and labels, and a public repository would hand them
out to everyone. The public game starts with no music; each friend adds their own.

**On the home screen** a small **Now playing** line sits in the bottom row, between the car and
the key hints (it fades after a few seconds and lights up again on each new track). Click it,
press **Tab**, or **△ / Y** on a controller to open the music page. In a race, a new track shows
as a short note at the top.

**The music page** (Home → Music, or Settings → Music menu), laid out like a football game's
soundtrack screen:
- left: every track with its cover and a tick (in the rotation or not); right: the selected
  track, big, with its buttons; bottom: what's playing now, with a progress bar.
- **✕ / Enter**: play the selected track now. When it ends, the shuffled rotation carries on.
- **R1 / X**: tick or untick it. **□ / T**: all on, or all off. **△ / Y**: play or stop.
- **L3 + R3 / M**: skip (works everywhere, in races too). **○ / Esc / Tab**: back.
- **Music volume** (its own, separate from the game sound) and **In races** on/off.

**Settings → Sound**: Music (play/stop), Music menu, Skip track, Music volume, Music in races,
plus the Engine, Effects and Sirens volumes from 4C.2.

## New in Phase 4C.2: online races with friends at home

(4C.2 also brought a Spotify playlist; Phase 4D.1 replaced it with the built-in music above.)

**Online with friends at home**: see "How to play" at the top and "Racing online with friends".

## New in Phase 4C: the big visual upgrade

**Where the assets come from.** The plan was to download CC0 textures and models from Poly Haven
and ambientCG. Those sites can't be reached from the machine this was built on, so every asset is
**generated in code** instead, at start-up, with nothing to download:
- `src/world/MaterialBaker.ts` paints each surface on the GPU with a shader into a texture
  (albedo + normal map), reads it back once and frees the render target. All patterns use
  periodic noise, so they tile without seams. A bake takes a few milliseconds.
- `src/world/Vegetation.ts` builds the trees from primitives (jittered cones, icospheres,
  stretched spheres) and renders them once from the side to make the forest impostors.
- The grass blades are drawn on a canvas.

If you want real scanned textures later, the swap is small: load the images and put them where
`bakeMaterials()` returns its maps (same `map` / `normal` pairs).

**Materials** (albedo + normal map each):
- **Asphalt** (2048² when the GPU allows, otherwise 1024²): fine aggregate with lighter stones,
  darker repair patches with sealed edges, thin hairline cracks, rubber laid down in the middle
  of the road, oil drips, and worn, chipped white edge lines.
- **Kerbs:** red and white 1 m blocks, chipped paint, dark joints, a ribbed top.
- **Grass:** light and dark clumps, dry patches, bare earth with small stones.
- **Concrete aprons:** cast slabs with joints, trowel marks, oil stains, tyre marks.
- **Rock** for the hills (sampled triplanar, so steep faces don't stretch).
- **Macro variation:** every ground material is lightened and darkened over 25–90 m in world
  space, so repeating tiles don't show from a distance.

**Terrain** (`src/world/Terrain.ts`): a height-field ring from just outside the fence (700 m
from the centre) to 2.9 km.
- Gentle grassy foothills first, then ridged ranges up to about 500 m, with some valleys left low.
- The shader blends grass, dirt and rock by slope and height; higher grass gets darker and greener.
- Aerial perspective: the hills take half the fog of the flat world, the fog thins with
  altitude, and far away it turns a cool blue-grey instead of the warm ground haze, so ranges
  fade in layers instead of vanishing. The old distant ridgelines stay behind as the farthest layer.
- One mesh, one draw call. The car can't reach the hills (the fence is still the edge of the world).

**Trees, forests and grass** (`src/world/Vegetation.ts`):
- **Three species:** pine (five jagged tiers), broadleaf (a cluster of lumpy crowns on a forked
  trunk) and cypress (tall and narrow). Each has soft crown normals (it shades like a crown,
  not like facets), ambient occlusion baked into the colours, random lean, turn, proportions
  and tint. They sit on the terrain height.
- **Wind:** trunks bend more towards the top, leaves flutter, every tree has its own phase. In
  rain the wind picks up.
- **Hillside forests:** up to 14,000 impostor cards in clumps and clearings on the foothills,
  using pictures rendered from the same 3D trees, so near and far trees match.
- **Grass clumps** along the track edges (up to 24,000): drawn blades on crossed cards, swaying,
  shrinking away beyond about 70 m, lit like the ground. Main camera only (not drawn in the
  wet-road mirror or the cockpit mirrors).
- **Cost:** 3 draw calls for the trees, 1 for the forests, 1 for the grass. By quality:

  | | Low | Medium | High | Ultra |
  |---|---|---|---|---|
  | Grass clumps | off | 35% | 70% | 100% |
  | Hillside forests | 35% | 60% | 100% | 100% |

**Image pipeline:**
- **Tone mapping** (Settings → Tone mapping): *Filmic (ACES)*, the punchy look you had so far
  (default), or *Natural (AgX)*, softer highlights and truer colour (exposure is raised a little
  to match).
- **SMAA** on Medium (Medium has no MSAA). High and Ultra keep 4× MSAA.
- **Lens fringe** (Settings → Lens fringe): slight colour fringing at the screen edges, like a
  real lens. On by default.
- The per-condition colour grade (shadow and highlight tints and saturation for each weather and
  time of day) and bloom carry over from Phase 3D.

**Before / after pictures:** `docs/compare/` has six side-by-side pictures (4B.2 left, 4C
right) at fixed spots: the start straight, trackside grass, the hills, an overview, night rain
and dusk rain. `tools/compare.py` makes them (see the top of the file for how to run it).

**Dev:** `__apex.shotCam = [x, y, z, lookX, lookY, lookZ, fov]` holds the camera at a fixed spot
(`null` to release).

**Not done in 4C:**
- **TAA** (temporal anti-aliasing): not added. With the motion blur and the wet-road mirror it
  would need careful motion vectors to avoid ghosting; MSAA + SMAA cover the edges for now.
- **Lens dirt** on the bloom: not added.
- **Sky:** the existing physical sky and cloud deck are unchanged (no new volumetric clouds).
- **Car materials:** unchanged in this phase (the paint already has clearcoat, flakes and the
  reflection probe from 3D).
- **Real scanned textures:** see above; the sites are blocked here, so everything is generated.
- **Frame-rate targets** (60 fps on High on an RTX 3050 laptop, 45+ on Ultra) can only be
  checked on your machine: press **F4** in a night-rain race and send me the result. Measured
  here at the start grid on High: draw calls 721 → 734 in night rain (the CPU cost that mattered
  in 4B.2 barely moves); triangles roughly double (about 1.1M → 2.1M), which is GPU work an RTX
  3050 handles easily but a built-in chip will feel. If it drops, Medium halves the grass and
  thins the forests.

## New in Phase 4B.2: heavy rain, lens drops and a smoother frame rate

**Rain intensity.** Rain now has a strength from 0 to 1 (about 0.3 light, 0.6 rain, 1.0 a
downpour).
- In a race it changes on its own over minutes: showers build into downpours and ease off.
- Settings → Rain strength: Changing / Light / Heavy / Downpour.
- Online, the host's rain is sent to everyone, so all players get wet together.
- It drives everything:
  - how many streaks there are, how bright and how long (still capped, so no hyperspace tunnel)
  - splashes and road wetness (grip, puddle shine, reflections)
  - fog
  - how fast lens drops gather
  - the windscreen rain in the cockpit, where the wiper runs intermittent in a light shower,
    normal in rain and fast in a downpour

**Lens drops (outside views)** are back on by default (Settings → Lens drops: Auto / Off).
- Each drop is a small lens. It shows the scene behind it shrunk and flipped, slightly soft,
  with a gentle rim where the light catches it. There are no dark outlines.
- Sizes mix: lots of tiny beads (High and Ultra), plus medium and large drops.
- The big ones slide slowly **down** the lens, wobbling, and leave a thin wet trail that fades.
- Speed never pushes them sideways. It only makes them gather faster (you drive into the rain),
  and the biggest ones near the edges tremble.
- The middle of the screen only ever gets a light covering; the edges and corners take most.
- A drop in front of a lamp, tail light or police bar glows.
- They take about 10 s to dry once the rain stops, and a nitrous burst flicks some off.

**Smoother frame rate.**
- **F3** now shows where the frame time goes:
  - CPU and GPU time
  - the graphics chip in use
  - milliseconds for physics, AI, police, effects, environment, HUD and scene
  - each render pass (main, wet road, paint probe, mirrors) with its draw calls
- **F4** runs a 30 s benchmark: the camera flies round the track at night in a downpour (Heat 5
  in a pursuit). It reports average fps, 1% low, CPU and GPU time, and copies the result to the
  clipboard.
- **What the measurement showed:** on Image-1/3-type scenes the frame was CPU-bound. The
  processor spends its time sending draw calls, and the wet-road mirror alone re-drew most of
  the scene. Particles and physics turned out to be cheap (a fraction of a millisecond), so they
  stayed on the CPU.
- **Fixes:**
  - Small details, rain, particles, name tags and road decals are left out of the extra passes
    (wet-road mirror, paint probe, mirrors).
  - Police cars and the pursuit breakers are merged into one draw call per material.
  - The paint probe updates every other frame.
  - The cockpit mirrors update one mirror per frame with a shorter view distance.
  - The minimap redraws at 30 Hz.
  - Per-frame allocations were removed from the reflection and post passes.
- **Target 60 fps** (on by default): when frames run long, the game lowers the render resolution
  in small steps if the graphics card is the limit (down to 70%). If the processor is the
  limit, the wet-road mirror refreshes every other frame instead (it stays lined up, one frame
  old). It restores both when there is room again.
- **Frame-rate cap:** 60 / 120 / Unlimited.
- **Settings → Graphics chip** shows which GPU the browser is drawing with. If it is a built-in
  chip, it explains how to switch the browser or Claude app to "High performance" in Windows
  Graphics settings. Plug the laptop in, too.

Draw calls before → after, same scenes, High, measured in the test browser:

| Scene | Before (4B) | After (4B.2) |
|---|---|---|
| Chase, pursuit Heat 5, night, rain | 1045 (main 559, wet road 418, probe 54) | ~700 (main ~450, wet road ~230, probe ~22) |
| Cockpit, pursuit, rain | 1257 (from your F3) | ~850 (mirrors 3×~250 → ~32 per frame) |

The test browser renders in software, so its fps means nothing. Please run F4 on your RTX 3050
(plugged in, High, 1080p) and send me the line it copies: that goes in this table.

## New in Phase 4B: realistic police and realistic rain

**Police**
- **Patrol sedan** (the main unit), an original full-size four-door:
  - bevelled panels with separate doors, windows and pillars
  - a push bar, mirrors and an A-pillar spotlight
  - black-and-white two-tone with clearcoat, a reflective stripe and "PROVING GROUNDS HIGHWAY
    PATROL" on the doors (invented words), and a roof number for the helicopter
  - steel wheels with hub caps, and two officers you can see through the glass
- **Unmarked car** (from Heat 4): the same sedan in dark metallic with no roof bar. Strobes hide
  in the grille, with a dash light bar behind the windscreen, rear-deck strobes and an antenna.
- **Heavy pickup** (now from Heat 3): the faceted crew-cab from 3C on the new light system.
- **Lights.** Each light bar has four module groups and runs real patterns:
  - quad flash at Heat 2 to 3, fast wig-wag at Heat 4 and up and on the pickup, alternating at
    Heat 1 and on roadblocks, dim cruise markers before they join or while they search
  - headlight wig-wag, grille and rear-deck strobes, and white alley lights at night
  - brake lights when they brake, reversing lights in reverse
  - the units nearest you share up to 4 real flashing lights (2 on Medium, 3 on High, 4 on Ultra);
    they alternate red and blue rather than washing everything purple
  - every bar lights the rain and smears red and blue streaks down a wet road
- **Sirens.** A wail far off, a yelp when they close in (or at Heat 3 and up), a phaser right on
  you, all with Doppler. A two-tone horn blast warns you a unit is about to ram.
- **Damage.** Hard knocks dent the nose and cave in the doors (blended dent shapes). A battered
  unit smokes from the bonnet, and a wrecked one has lost half its light bar. Damage comes from
  the host, so friends online see the same dents.
- **Life.** Units throw spray in the wet and smoke their tyres when they slide.
- **Levels of detail.** Full detail within 60 m, a plain shell to 200 m, and beyond that a
  glowing light-bar sprite.
- **Helicopter.** A smooth lathe-turned fuselage with a "PG AIR ONE" band and a glass nose. It
  has an engine fairing, a fenced tail rotor and skids that curl up at the front. The rotor blurs
  into a disc, and it carries a strobe and nav lights. Its searchlight beam shows in rain and fog
  as well as at night, and the down-wash throws a ring of spray on a wet track.

**Rain** (see `apex-pursuit-rain-prompt.txt` for the full brief)
- **No more bubbles on the camera.** Lens drops are **off** by default. Settings → "Lens drops
  (outside views)" → Light gives a few small, still drops with a gentle refraction; they no
  longer run sideways.
- **Streaks.**
  - Short, thin and capped in length, so they never fan out from the centre at speed.
  - They fade before the lens and fall at real rain speed with gusting wind.
  - They are **lit**: nearly invisible in the dark, bright where they cross a street lamp,
    your headlight beams, tail lights or a police bar.
- **Spray.** Every car on a wet road throws a rooster tail off each rear tyre and a thinner mist
  off the fronts. The spray grows with speed, hangs in the air and settles, and tail lights glow
  red in it. Rivals and police throw spray too.
- **Splashes.** Small rings flash on the road round you, lit the same way.
- **Road streaks.** Light streaks on the wet road are longer in the rain, and car lights streak
  at dusk too, not just at night.

## New in Phase 4A: HUD fixes, cameras and the cockpit

- **HUD zones.** Every HUD box keeps to its own zone: Heat top-left, race panel top-centre, event
  panel top-right, minimap bottom-left, rev dial bottom-right, Busted / Evade meters
  bottom-centre. Police radio lines and toasts now share one **call-out lane** under the race
  panel (two lines at most, newest pushes the oldest out), so the dispatcher no longer covers
  your position, lap and time. Big call-outs (3-2-1, SET, GO, JUMP START, lap times) sit below
  the lane.
- **Fits any window.** The whole HUD scales as one with min(width/1280, height/720), clamped
  0.7–1.15, times your HUD-size setting, and re-fits whenever the window changes size. Under
  900 px wide a compact layout kicks in (smaller panels, the event board shows just your row).
  `tools/hudcheck.py` fills every slot at once (radio line, toast, pop, recovery prompt, meters,
  sound hint) and checks that nothing overlaps or leaves the window at 1920×1080, 1280×720,
  1050×750, 960×540, 800×600 and 640×360, in the chase and hood cameras. All 12 pass.
- **Rain on the lens, redone.** Each drop is now a small lens: it shows the scene behind it
  shrunk and flipped, a little softer, with a bright rim and glint where it catches the light,
  and no dark outline. At speed the drops run sideways towards the edges, stretch and break up;
  they bead up over a few seconds and dry off quickly once the rain stops. Medium uses one
  layer of drops, High and Ultra two. Lens drops show in the chase and bumper views only.
- **Cameras.** Chase near, chase far, hood, bumper, **cockpit** and cinematic (C / △), and the
  game remembers your choice. Chase cameras are spring-damped, widen with speed and nitrous,
  and are kept out of walls by a ray against the world's colliders. **Z / X** look left and
  right (the chase camera swings round to show the side of the car; in the car your head
  turns), the right stick or a right-button mouse drag looks around freely and springs back.
- **Cockpit.** An original interior for the Phantom X1, under its bubble canopy:
  - central seat, an angular dash with a cyan LED line, and a carbon binnacle
  - a digital cluster showing live rpm, speed, gear and nitrous
  - a flat-bottomed wheel with shift lights and paddles; it turns 6.5× the front-wheel angle
  - gloved hands that stay on the rim, the right one pulls the paddle on up-shifts and the left
    one on down-shifts
  - a roll hoop, door cards and a lined roof
  - door mirrors and a rear camera mirror fed by one shared render target (every frame on
    High and Ultra, every other frame on Medium, a plain mirror tint on Low)
  - your head leans with cornering and nods under braking, and shakes a little on kerbs
  - windscreen rain with a working wiper that parks when the rain stops
  - a soft dash glow at night, and a cabin sound mix (muffled exhaust, louder intake, less wind)
  - rumble at the rev limiter and a light tick as the wiper turns round
  - option: hide the big HUD rev dial in this view (Settings → Rev dial in the cockpit)
  Looking back from the cockpit uses a camera on the tail, as the seat is in the way.
- **Hood and bumper mirror.** The race panel now moves down under the rear-view mirror instead
  of sitting behind it. In very short windows (under 480 px tall) the mirror is left off.

## New in Phase 3B: the in-race HUD

The race screen now follows the reference layout, and the centre of the screen is left clear.

- **Instrument cluster (bottom right).** A 0–10 ×1000 rpm analog dial with the red zone from 8,
  a cyan needle with a glow and a lit arc behind it, a big gear number, and the speed in a boxed
  panel. Small BOOST and N₂O gauges sit beside it. The gear blinks red and a shift light flashes
  just before the redline. The dial face is drawn once and cached, so each frame only draws the
  needles and numbers.
- **Minimap (bottom left).** A rounded square tilted back in perspective. It turns with the car
  (heading up), with you near the bottom so you see more road ahead, and zooms out as you speed
  up. Roads are light lines with the racing line in cyan. Rivals show in their paint colours and
  are pinned to the edge when off the map. Police flash red and blue (amber and blue in
  colour-blind-safe mode), and the helicopter, roadblocks, spike strips, work zones, speed traps,
  breakers and the chequered finish line all have their own marks.
- **Event panel (top right).** The event's name, a type icon, and a line with the race type,
  laps, weather and time. Under it is a small leaderboard: the leader plus the cars around you,
  each with their colour and the gap to you in seconds. It refreshes 4 times a second. Last and
  best lap sit at the bottom. In Free run it becomes a time-trial panel.
- **Top centre.** The event marker (red in a Pursuit Race), position, lap and lap time, and
  under them the gap to the car ahead (▲) and the car behind (▼). Gaps are estimated from the
  distance between you and your current speed.
- **Start lights with a random hold.** After 3, 2, 1 the lights go to SET and wait a random
  0.35–1.35 s before GO. Revving on the lights is fine, but stabbing the throttle during SET to
  guess the go is a **jump start**: you stay on the line for 1 s after everyone leaves. Online,
  the host's hold is sent to everyone so all players see the same lights.
- **Named events and Next event.** Six invented events (Neon Mile, Wet Asphalt, Blackout Run,
  Last Light, Storm Warning, Midnight Ten) mix circuit and pursuit races, lap counts, weather and
  time. The event card shows the name, and the results screen has a **Next event** button that
  sets up the next one. Online, only the host gets the button, and everyone goes to the new
  grid together.

Measured in the headless test browser (software rendering, slower than any real PC), the
cluster, text and minimap together cost about 0.4 ms a frame, under the 1 ms budget.

## New in Phase 3D: graphics for the RTX 3050

All of it is driven by the presets in `QUALITY` (`src/fx/PostFX.ts`); new code in
`src/fx/Reflections.ts`, `src/fx/GpuTimer.ts`, `src/world/StaticBatch.ts`, `src/ui/PhotoMode.ts`
and `src/game/Ghost.ts`.

| | Low | Medium | High | Ultra |
|---|---|---|---|---|
| Resolution scale (× screen, capped at the display's) | 0.75 | 1 | 1.25 | 1.5 |
| Sun shadow (close-up, ±42 m round the car) | off | 1024 | 2048 | 4096 |
| Distant shadow (baked 4096² of the static world) | off | on | on | on |
| Wet-road mirror (render size × screen) | light streaks | 30% | 45% | 60% |
| Paint reflection probe on your car | off | off | 128² cube | 256² cube |
| Ambient occlusion (GTAO) | off | off | off | on |
| Camera motion blur (depth buffer) | off | off | on | on |
| MSAA / anisotropic filtering | 0 / 2× | 0 / 4× | 4 / 8× | 4 / 16× |
| Tyre smoke density | 0.7 | 1 | 1.3 | 1.5 |

- **Real wet-road reflections**: in rain the scene is drawn a second time from a camera mirrored
  in the road; the road, kerbs and paved areas show it where they are wet, pulled into vertical
  streaks by roughness, rippled by rain, stronger at grazing angles and mirror-sharp in puddles.
  Cars, tail lights, headlights, police light bars, lamps, gantries and buildings all reflect.
  Low keeps the cheap light streaks.
- **Paint reflections**: a cube camera follows your car and renders one face a frame, so the
  paint reflects what is really around it (rivals, police lights, lamps) instead of only the sky.
- **Shadows**: a sharp close-up sun shadow plus a baked distant shadow, so buildings, stands and
  trees shade the ground out to the horizon (re-baked when the sun moves).
- **Motion blur** reprojects every pixel with last frame's camera; pixels on a car use that car's
  own motion, so the car you follow stays sharp while the scenery streaks.
- **Lit tyre smoke**: thicker, longer-lasting clouds lit by the sky, the sun and street lamps,
  with tail lights, brake lights and police light bars glowing red and blue through them.
- **Dusk to night**: a new Time option; the race starts at dusk and ends at night (sun sets,
  lamps and headlights come up, stars appear). Works with every weather and online.
- **Photo mode** (Pause → Photo mode): free camera within 90 m of your car, depth of field
  (focus, aperture), exposure, a thirds grid, hidden HUD, and Save, which downloads a PNG.
- **Ghost car** in Free run: your best lap per edition is recorded and replayed as a see-through
  car, saved on this device. Settings → Ghost car turns it off.
- **Rear-view mirror** in the hood and bumper cameras (Settings → Rear-view mirror).
- **Level of detail**: rival cars drop brake discs and calipers beyond 45 m and small trim
  beyond 130 m (and stop casting shadows); your own car is always full detail.
- **Performance pass**: static scenery is merged per 160 m map cell (one draw call per material
  per cell, frustum culling kept); fewer per-frame allocations in the pursuit code.
- **Performance overlay**: F3 (or the backquote key, or Settings → Performance overlay) shows FPS,
  frame time, GPU time (where the browser supports timer queries), resolution, draw calls,
  triangles and which effects are on. The automatic step-down to a lower preset still runs when
  you haven't picked one yourself.

**Measured frame rates.** The build machine has no GPU (software rendering), so its numbers say
nothing about an RTX 3050. Measure with F3 on your laptop at 1080p and note them here:

| Preset | Clear dusk | Night rain, 8 cars | Pursuit, Heat 5 |
|---|---|---|---|
| Medium | | | |
| High | | | |
| Ultra | | | |

## New in Phase 3C-3: Pursuit Races

Pick **Pursuit** on the home screen (or *Pursuit race* on the event card). Tunables are in `POLICE`
in `src/config.ts`; the logic is `src/game/Pursuit.ts` (no rendering), drawn by
`src/world/PursuitView.ts`, `src/vehicle/PoliceCar.ts` and `src/vehicle/Helicopter.ts`.

- **Pacing (by share of the race)**: lap 1 is clean, with the speed-camera gantries visible but
  off. From lap 2 the cameras are live (over 200 km/h flashes you and adds Heat) and three work
  zones close one side of the track with cones, water-filled barriers and sawhorses (all
  breakable; they stand again each new lap). Police leave the pit lane at 40% of the race: start
  of lap 2 of 3, lap 3 of 5, lap 4 of 8.
- **Heat 1–5** decides the response: 1 two cruisers following and boxing you in; 2 three
  cruisers, PIT manoeuvres and rolling blocks; 3 four cruisers and roadblocks (two cruisers and
  concrete barriers across the track and the run-off, one 5 m gap) set ahead of the leader;
  4 spike strips (4 s of punctured tyres: about half the grip and much less pull) and a rammer;
  5 a second rammer and the helicopter, which keeps you in its searchlight.
  Heat rises with camera flashes, ramming police, smashing barriers and long chases in sight; it
  cools while nobody can see you. The HUD shows Heat, unit count and the Busted / Evade meters;
  the minimap marks police, roadblocks, spikes, work zones, cameras, breakers and the helicopter.
- **Busted**: under 15 km/h with police within 8 m fills the meter (about 3 s). Busted means a
  short slow-motion, the red Busted card, a fine (400 Speed Points × Heat) and a rolling restart
  behind the field after 5 s. Online, a teammate who rams the arresting cruiser within 5 s frees you.
- **Evade**: once they have seen you, 9 s with no police car or helicopter in sight (buildings,
  and trackside barriers at a distance, block the view) means *Evaded*: a bounty of 1,200 × Heat,
  Heat down a level and 9 s of searching before they come again.
- **Pursuit breakers**: scaffolding by the pit straight, a container stack and a timing tower,
  marked with orange chevrons. Drive past with police on your tail and the structure comes down
  across the track, wrecking the units behind you (bounty 1,500 each); they stand again two laps later.
- **Police vehicles** (original designs, invented livery "Proving Grounds Patrol"): a faceted
  matte-black crew-cab pickup with a full-width white LED nose bar, a roof bar flashing red and
  blue, bumper strobes and red / blue sill strips, on big off-road tyres; the Rammer is lifted,
  heavier and wears a steel push bar. They use the same physics as everyone, tuned heavier,
  torquier and slower (≈300 km/h), so you can outrun them on the straights. At night their
  beams and flashing pools light the road; on High and Ultra the two nearest also light the scene.
- **Sound**: sirens with Doppler shift for the two nearest units, a dispatcher with radio squelch
  and subtitles (spoken with the browser's speech voice; *Settings → Police radio voice* turns
  the voice off), camera flash and spike sounds. Rumble on camera flashes, police contact,
  spikes, barrier smashes, Busted, Evaded and breakers.
- **AI rivals** steer around work zones, roadblocks and police; police only chase a rival who rams them.
- **Online**: the host runs the police, traps and helicopter and sends them with the race; each
  player works out their own Busted / Evade / spikes / cameras; Heat is shared (guests report
  what they raised).

## New in Phase 3C-2: weather and time of day

- **Conditions**: the event card picks Weather (Clear, Cloudy, Rain, Random) and Time (Dusk,
  Night). Random rolls when the race starts. The home screen's drift scene shows your current
  choice. Online, the host's choice is sent to everyone (a guest sees a toast when it changes).
- **Cloudy**: overcast dome and solid cloud deck, flat grey light, short soft shadows, denser fog,
  a cooler, less saturated grade.
- **Rain**: GPU rain streaks around the camera that lean into you with speed; wet, darker tarmac
  with puddles in the roughness and stronger reflections; streak reflections of lamps, headlights
  and tail lights on the road; spray off every car's rear tyres; raindrops on the lens in the
  chase camera; rain and wet-tyre hiss in the audio; less tyre smoke and fainter skid marks.
- **Wet grip** (`WEATHER` in `src/config.ts`): tarmac 85%, kerbs 66%, grass 80%, run-off 80% of
  dry. 160–0 km/h takes 72 m instead of 64 m; the skid pad holds 1.35 g instead of 1.51 g.
  The AI scales its planned speeds to the wet grip (plus a small margin), so it brakes earlier;
  a hard AI laps in 75.0 s wet against 68.8 s dry, without touching a wall.
- **Night**: dark dome with twinkling stars and a moon (clear) or a low orange-lit cloud deck
  (cloudy / rain); 46 new street lamps all the way round the lap (plus the pit-straight and skid-pad
  floodlights), each with a pool of light on the road; lit windows and signs; headlight beams on
  the road for every car, tail-light glow and the Phantom X1 LED bar glowing on the tarmac; a
  real headlight spotlight on your car that lights rivals and barriers (Medium and up); the paint
  picks up lamp highlights from a night reflection map.
- **Quality presets stay honest** (`WEATHER.rainDrops`, `WEATHER.lampLights`): rain streaks
  1,800 / 4,500 / 9,000 / 14,000 and street-lamp spotlights 0 / 2 / 4 / 6 on Low / Medium / High /
  Ultra; everything else is cheap decals. Lens drops need the post-processing chain (Medium+).
- The home camera no longer passes through the drifting car.

## New in Phase 3C-1: handling, recovery, race flow

- **Handling modes** (Settings → Handling): *Arcade* (default, most forgiving), *Balanced*, and
  *Expert* (the original model, no help). Arcade caps the slide angle, catches slides harder,
  adds counter-steer help, slows steering at high speed, softens gear-change shunts and fades
  nitrous in, so the car stays smooth at 250+ km/h. Full lock at 150 km/h slides 9° instead of 32°.
- **Driving assists**: *Steering assist* (Off / Low / High) nudges you back toward the racing line
  near the edges and fades out when you steer hard; *Traction control* trims wheelspin;
  *Braking assist* keeps the car straight under heavy braking. All four sit in Settings and apply
  instantly, also mid-race.
- **Off-track recovery**: grass and run-off grip much better and drag less, so you can drive
  back on (about 2.4 s from beside the track, 5 s facing away). A wider paved run-off strip
  lines the circuit. If you are off track, stopped or going the wrong way for 3 s, a prompt
  appears; press **R / Share** to rejoin at once, or wait 6 s for the automatic rejoin. You come
  back on the racing line at a clear spot, rolling, and ghosted (blinking, no contact) for 2.5 s.
- **Keyboard throttle and brake ramp in** instead of snapping to 100%, for smoother corner exits.
- **Race flow**: Home → *Race* opens the event card (circuit drawing with sectors, length,
  estimated duration, the starting grid) where you pick 3, 5 or 8 laps and the rival level.
  Pursuit, cloudy, rain and night show as "soon" (3C-2 and 3C-3). The HUD shows *Lap n/N* and
  "Final lap". Crossing the line on the last lap: a moment of slow motion, *FINISHED 1st*, your
  car drives a cool-down lap on autopilot, then the results page (live times, gaps, best laps,
  Speed Points with a place bonus of 1,500 / 1,000 / 700 / …). Restart or go back to home.
- **Online**: the host's lap count is sent with the race, so everyone races the same distance.
  Free run stays endless.

## New in Phase 3A

- **Design system** (top of `index.html`): deep teal-black pages, cyan accent for selection and
  numbers, red kept for danger, the Outfit typeface, rounded cards with a cyan outline when
  selected, circular icon buttons, pill buttons, a faint diagonal stripe texture. Every menu
  page uses it: loading, home, car select, garage, pause, settings, controls, online box.
- **Navigation** (`src/ui/Nav.ts`): every page works with mouse, keyboard and DualShock 4.
  D-pad / stick / arrows move between controls, ✕ / Enter selects, ○ / Esc goes back, L1 / R1
  (Q / E) changes car. Pages slide and fade in 260 ms; reduced-motion settings shorten that.
- **Loading screen**: key art, a driving tip and real progress while the world builds.
- **Home**: the key art fades into a live scene of your car drifting circles on the skid pad.
  Menu: Race, Free run, Pursuit (arrives in 3C), Online with friends, Garage, Settings. The top
  row shows your driver name (click to edit), Speed Points, best lap and friends online.
- **Car select** (`src/vehicle/Cars.ts`): a card carousel of Phantom X1 editions with studio
  renders made from the real 3D car, stat bars and an in-use badge.

  | Edition | Livery | Tuning |
  | --- | --- | --- |
  | Street | Pearl White, pearl | the base car |
  | Sport | Racing Red, metallic | +6 % grip, +25 % downforce, more drag |
  | Nitro | Electric Blue, cyan underglow | 28 % slower nitrous burn, faster refill, a little less grip |
  | Pursuit | Gunmetal, matte | 16 % heavier, harder in contact, a touch more torque |

  A new car model is one entry in `CAR_MODELS` plus its editions.
- **Garage**: 8 factory paints plus a custom colour picker, finish (gloss, metallic, pearl,
  matte), rim colour, brake caliper colour and underglow. Saved in the browser.
- **Speed Points**: earned from banked drifts, air time and laps (more for a best lap).
  Editions can be gated behind them with the `unlock` field; all four are open for now.
- **Settings**: HUD size and colour-blind-safe colours added; pause menu gained Quit to home.
- **Online**: each player brings their own edition and look; the host still makes sure no two
  cars share a colour.

### Key art

The four pictures in `art/` (home 16:9 and 9:16, two loading screens) were generated with
Higgsfield (Nano Banana 2.1) from in-game renders of the Phantom X1, so the car matches the
model. The single-file build carries them inline; the published page loads them as its own files.

## Racing online with friends

Up to **4 players share one grid of 8**; AI fills the rest (2 players + 6 AI, 3 + 5, 4 + 4). Switch
it on with **Race online with friends** on the title screen or **Pause → Online race**, and set
your **Driver name** in the pause menu.

How it works: every player simulates their own car and publishes its state 20 times a second.
The player who has been in longest is the **host**: the host also runs the AI, sets the grid
(AI in front, players behind in joining order, no two cars the same colour) and owns the
starting lights. A new player joining sends everyone back to the grid. If the host leaves, the
next player takes over and restarts. The host's Rivals and Rival difficulty settings apply to all.
An online race cannot pause: with the menu open, your car just coasts.

**Phase 4C.2 (friends at their own homes)**: join by link from any copy of the game, one-click
internet hosting through a Cloudflare quick tunnel (`server/host.mjs`), a lobby with Ready and
Start, late joiners wait for the next race, an AI takes over a friend's car when they drop out,
room passwords, ping in the lobby, smoother remote cars at internet latency, and a version check
(everyone needs the same version of the game: protocol 2). This replaces "a new player joining
sends everyone back to the grid". Test: `tools/nettest.py` runs four players through the relay
(lobby, Ready, a 150 ms laggy player, a drop-out taken over by the AI, a late joiner, a wrong
password).

Ways to connect:

1. **As a shared claude.ai page.** Share the page with your friends from its Share menu. Friends
   who are signed in and have been given access open the same page and switch Online race on.
   A public link alone does not carry the live connection.
2. **Your own relay server** (anyone with a browser can join, no accounts):

   ```bash
   npm install
   npm run play:online        # builds, then serves the game + relay on http://localhost:8080
   ```

   The server prints the links. On the same Wi-Fi, friends open `http://<your-ip>:8080/?room=friends`.
   From home: `node server/host.mjs --internet` (what `Host online race.bat` runs) adds a public link.
   Over the internet, put the project on any Node host (Render, Railway, Fly.io, a VPS): start
   command `npm run play:online`, port from the `PORT` variable. Then share
   `https://<your-app-address>/?room=friends`. Any `?room=` name makes a separate race.

The relay (`server/relay.mjs`) is about 90 lines and holds no game logic. Each machine is the
authority for its own car, which is simple and lag-tolerant but not cheat-proof; a
server-authoritative mode is a later step. Not synced yet: knocked-over cones and barrels.

## New in Stage 2A

- **Eight-car grid**: you start 8th behind seven AI rivals, all in Phantom X1s. Every car has a
  different paint; changing yours swaps with whoever had it. Rivals carry a number and name tag.
- **Starting lights**: 3-2-1-GO with beeps and rumble. Cars are held on the grid, but you can
  rev and spin the rears while you wait.
- **AI drivers** (`src/ai/`): follow a computed racing line and speed plan, brake before turn-in,
  pull out to pass, hold a gap when alongside, defend (the "blocker" style), use nitrous on
  straights, make the odd mistake, and reverse out or get placed back on track if stranded.
  They use the same physics and nitrous tank as you. Three levels: easy laps in about 77 s,
  medium 71 s, hard 67.5 s. The rubber band is at most ±3.5 % of corner grip.
- **Car-to-car collisions** (`src/vehicle/CarCollisions.ts`): impulse-based, with sparks, sound,
  camera shake and rumble.
- **Slipstream**: tucking in behind another car cuts aero drag by up to 32 %.
- **HUD**: race position, lap number, rivals on the minimap in their paint colours.
- **Pause menu**: Rivals (7 cars / off for free run), Rival difficulty, Restart from the grid.
- One shared car model: geometry and materials are built once, so eight cars cost about 330
  draw calls in total.

Not in yet (next steps of Stage 2): race length and finish, results, garage, police traps.

## What came with Stage 1

- **Phantom X1**: procedural lofted body with real wheel-arch cut-outs, bubble canopy, full-width
  LED light bar, splitter, side intakes, turbine wheels, clear-coat metallic paint. Eight paints.
- **Physics** (`src/vehicle/VehiclePhysics.ts`): deterministic 120 Hz model. Saturating tyre
  curves, rear-drive friction circle, drift sustain and catch assists, 4-corner suspension with
  bump stops (weight transfer, kerbs, jumps), 7-speed auto/manual gearbox, nitrous, wall impacts.
  It has no rendering imports, so the same file can run on the server for reconciliation later.
- **Proving grounds**: 3.26 km circuit with lap timing, skid pad, link road, two ramps, cones and
  barrels to hit, barriers, pit complex, billboards for made-up sponsors, dusk lighting.
- **Cameras**: chase (speed FOV, drift swing, shake), hood, bumper, cinematic.
- **Effects**: tyre smoke, dust, sparks, skid marks, nitrous flames, bloom, radial speed blur,
  chromatic aberration, speed lines, colour grade, vignette, grain. Four quality presets, with
  automatic step-down if the frame rate stays low.
- **Audio**: synthesised engine, intake, blow-off, tyres, wind, nitrous, impacts, horn.
- **HUD**: speed, gear, rev bar, nitrous, lap times, minimap, drift and air-time call-outs.

## Layout

```
src/
  main.ts                 game loop and wiring
  config.ts               every tunable number (see below)
  core/                   math helpers, saved settings
  vehicle/                VehiclePhysics.ts (simulation), CarCollisions.ts, PhantomX1.ts (3D model), Cars.ts (editions, garage)
  ai/                     RacingLine.ts (line + speed plan), AIDriver.ts (one rival's brain)
  ui/                     Screens.ts (loading, home, car select, garage), Nav.ts, CardRenders.ts, Menu.ts,
                          HUD.ts (in-race overlay), Cluster.ts (rev dial), MiniMap.ts (rotating map)
  game/                   Race.ts (everyone on track: steps, contact, slipstream, positions), LapTimer.ts
  net/                    Transport.ts (page room / WebSocket relay / browser tabs), OnlineSession.ts (host, grid, sync)
  world/                  WorldData.ts (track, surfaces, colliders: logic only),
                          WorldBuilder.ts (meshes), Props.ts, textures.ts,
                          MaterialBaker.ts (GPU-painted PBR textures), Terrain.ts (hills),
                          Vegetation.ts (trees, forests, grass), venues.ts (track + facility
                          per venue), dressing/ (each venue's background detail)
  input/                  InputManager.ts (keyboard + Gamepad API), Haptics.ts (rumble mixer)
  camera/ fx/ audio/ ui/
tools/physics-test.ts     headless regression checks
tools/hudcheck.py         HUD overlap check at six window sizes (needs dist/ served on :8901)
tools/nettest.py          four players online through the relay: lobby, lag, drop-out, late joiner, password
tools/compare.py          before/after pictures at six fixed spots into docs/compare/
server/relay.mjs          serves the game and relays player states for online play (rooms, passwords, ping)
server/host.mjs           host from home: relay + Cloudflare quick tunnel, prints and copies the link
play/ApexPursuit.html     prebuilt single-file game (npm run build:play refreshes it)
Host online race.bat      Windows: start the relay for online play (host-online.sh on macOS / Linux)
build.mjs                 esbuild bundling
```

## Tunable parameters (`src/config.ts`)

| Group | Examples |
| --- | --- |
| `VEHICLE` chassis | `mass`, `yawInertia`, `cgToFront/Rear`, `halfTrack`, `wheelRadius` |
| `VEHICLE` suspension | `staticCompression` (ride frequency), `bumpTravel`, `dampingRatio` |
| `VEHICLE` engine | `torque`, `gearRatios`, `finalDrive`, `upshiftRpm`, `redlineRpm`, `shiftTime` |
| `VEHICLE` tyres | `gripAsphalt/Kerb/Grass`, `tyreB`, `tyreC`, `tractionBoost`, `powerSlide`, `spinSlideLoss` |
| `VEHICLE` drift feel | `driftSustain`, `driftAngleLimit`, `driftCatch`, `driftDamping`, `handbrakeGrip`, `counterSteerAssist` |
| `VEHICLE` aero | `dragCoef` (top speed), `downforce`, `grassDragBase/Speed` |
| `VEHICLE` steering | `steerMax`, `steerGain`, `steerRateDigital`, `steerRateAnalog` |
| `VEHICLE` nitrous | `nitroTorque`, `nitroAccel`, `nitroFadeSpeed`, `nitroBurn`, `nitroRegen*` |
| `VEHICLE` racing | `draftDrag`, `draftRange`, `carRadius`, `carRestitution`, `carFriction`, `carYawKick` |
| `AI` | `levels` (grip, power, nitrous per difficulty), `cornerGrip`, `brakeDecel`, `steerGain`, `laneRate`, `passGap`, `rubberBand`, `mistakeEvery`, `stuckTime`, `respawnTime` |
| `RIVALS` | each rival's name, number and style (aggressive, clean, blocker) |
| `HAPTICS` | `engineGain`, `slipGain`, `nitroGain`, `roughGrass/Kerb`, `speedBuzzFrom`, `tickMs` |
| `WORLD` | `trackHalfWidth`, `kerbWidth`, bounds |
| `PAINTS` | name, colour, metalness, roughness, clear coat |
| `RACE_FLOW` | start hold range, jump-start penalty, leaderboard refresh rate |
| `CAMERA` | chase near / far distances, heights and lag, hood / bumper / cockpit field of view, head movement, look angles, wall margin |
| `COCKPIT` | eye and wheel position, steering ratio, mirror resolution, wiper speed and sweep |
| `HUD_FIT` | HUD auto-scale limits and how many call-outs show at once |
| `LENS` | lens drops: how fast they gather (and faster at speed), how fast they dry, how light the middle of the screen stays |
| `PERF` | dynamic resolution floor and step, benchmark length and camera speed |
| `POLICE_LOOK` | police detail distances, light-bar brightness, damage thresholds, shared light count, horn range |
| `RAIN` | fall speed, wind, streak exposure and length cap, near fade, opacity, splash radius, lens-drop density |
| `POLICE.units` | units per Heat level: [patrol sedans, heavy pickups, unmarked] |
| `EVENTS` | the named event ladder used by Next event |

Reference numbers from the test suite: 0–100 km/h in 2.7 s, 360 km/h top speed (413 on
nitrous), 200–0 km/h in 98 m. The circuit layout is the `CONTROL` point list at the top of
`src/world/WorldData.ts`.

## Roadmap

1. Drivable Phantom X1, test track, cameras, keyboard + DualShock 4 with rumble (done)
2. Circuit racing with 7 AI rivals, car contact, slipstream, online play for 4 (done)
3. Phase 3
   - 3A. Design system, home, car select, garage, loading, restyled menus (done)
   - 3C-1. Handling modes, assists, off-track recovery, event card, finish and results (done)
   - 3C-2. Weather (cloudy, rain) and time of day (dusk, night) (done)
   - 3C-3. Pursuit Races: police, Heat, traps, roadblocks, spikes, breakers, helicopter (done)
   - 3D. RTX 3050 graphics: wet-road mirror, paint probe, shadows, AO, motion blur, lit smoke,
     dusk to night, photo mode, ghost car, mirror, LODs, performance pass (done)
   - 3B. In-race HUD: instrument cluster, tilted rotating minimap, event panel with live
     leaderboard, gaps, start hold and jump starts, named events with Next event (done)
4. Phase 4
   - 4A. HUD zones and auto-fit, HUD overlap check, lens rain rewrite, camera set with a full
     cockpit, mirrors and look controls (done)
   - 4B. Realistic police (patrol sedan, unmarked, heavy pickup), light patterns, sirens,
     horn, damage, LODs, helicopter; realistic rain (lit streaks, spray, splashes) (done)
   - 4B.2. Rain intensity (changing showers to downpours), realistic lens drops that slide
     down, and the smooth-60 pass: F3 timing breakdown, F4 benchmark, fewer draw calls,
     dynamic resolution, frame cap (done)
   - 4C. The big visual upgrade: GPU-painted materials, terrain and mountain ranges, trees,
     forests and grass with wind, aerial haze, AgX option, SMAA, lens fringe, before/after
     pictures (done). Still to do: TAA, lens dirt, new sky, car materials
   - 4C.2. Sound mixer; online races with friends at their own homes: join by link,
     one-click hosting, lobby, late joiners, AI takes over drop-outs, passwords (done)
   - **4D. Background detail around the circuit (grandstands with a reacting crowd, lit
     garages, marshals, catch fences, tyre walls, gravel, flags, floodlights, car park, power
     lines, a town and a highway at night, birds) and the venue system (done)**
   - 4D.1. Built-in music instead of Spotify: music packs, Add music, a Now playing line on
     home, and the music page with ticks, play-now, all on/off and its own volume (done)
   - 4E. Air One: a live police helicopter (searchlight, rotor wash, sound, smoke, spike
     strips, shock charges), gravel traps that drive like gravel, floodlights that light the
     track (done)
   - 4F. Smarter police: squads, roadblock gaps, a pursuit bounty, the search and hiding
     spots; searchlight shadows, floodlights that light the cars (done)
   - 4F.1. Real searchlight shadows, the Medium haze fixed, Air One smooth and steady
     online, its lights at night (done)
   - 4G. The sky: sunsets, moving clouds, stars and the Milky Way, a crescent moon,
     shooting stars, lightning and thunder, crows, lens dirt (done)
   - 4G.2. Online music from the host, audible thunder, a cheaper sky, TAA, paint and glass
     with rain beads, trackside detail (done)
   - 4G.3. Thunder on time with the lightning, deeper, one per strike, controller rumble in
     sync, silent in the menus (done)
   - 4.5. Real cars from car packs: the import tool, car select, own handling, the game's
     materials, cockpit in the model's seat, LODs, online by name with a Phantom X1 stand-in (done)
   - 4.6. The 911 GT3 RS ships with the game: real engine, gearbox and aero numbers, a flat-six
     voice, factory colours, rivals in it, a middle-distance LOD, its own hood and bumper cameras
     (done)
   - 4H. Garage and career: money from bounties, upgrades, liveries, an event ladder (next)
5. Phase 5
   - 5A. Hanagiri Pass: a 10.1 km mountain lap with height-field terrain, snow, cherry blossom,
     torii, the shrine, the village, guard rails, valley mist, a Snow weather, slope physics, and
     the pursuit, Air One and online play on the mountain (done)
   - 5B. Sprints and touge battles on Hanagiri, snow on the road with its own grip, wet
     handling, the ride and bump-stop fix (done)
   - 5B.1. 1–3 laps on Hanagiri, police from halfway round lap 1, online tested there (done)
   - **5C. Hanagiri Winter: six zones along the lap, real tree models, real 3D peaks, realistic
     landmarks, the Snow weather as the winter; a still grid start, no wall climbing, realistic
     wheels and tyres (this build)**
   - 4D. Proving Grounds background dressing; venue system ready for Phase 5 (a mountain pass)
