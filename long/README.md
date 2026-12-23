# Lóng 朧

A one-screen 3D landing page. Scrolling moves a camera from a survey map, to a Chinese timber hall that builds itself, down through falling ice, across a frozen lake, and up to a traditional Chinese dragon with no teeth.

朧 means hazy moonlight. The character is 月 (moon) next to 龍 (dragon), and it is pronounced like the word for dragon.

This is a concept site. The brand and both projects (Cáng and Dēng) are made up. The pacing and the near-invisible HUD take after igloo.inc; the models, copy, name and code are original.

## Run it

```sh
npm install
npm run dev        # http://localhost:5173, add ?debug for draw calls and frame rate
npm run build      # type check, then dist/
npm run shots      # screenshots of every act from dist/ (needs Playwright)
npm run check      # scroll, touch, keyboard, reduced motion and no-WebGL checks on dist/ (needs Playwright)
```

## Put it online for free

**GitHub Pages.** `.github/workflows/pages.yml` is already set up. In the repository, go to Settings > Pages and set Source to GitHub Actions. Every change to `long/` on the default branch is then published to `https://<your username>.github.io/<repository>/`.

**Cloudflare Pages, Vercel or Netlify.** Import the repository and set the root directory to `long`, the build command to `npm run build` and the output folder to `dist`.

A visit downloads about 7 MB the first time. GitHub Pages allows roughly 100 GB a month.

`npm run build:claude` makes `dist-claude/`, a version for claude.ai pages. They do not serve `.glb` or `.bin` files to people on a public link, so that build keeps them inside the script.

## How scrolling works

One swipe, wheel tick or arrow key starts a flight to the next scene. More scrolling hurries it and scrolling back turns it round. The timing is in `goTo` in `src/scene/engine.ts`. Where the camera turns hard the flight takes longer, so it never whips round: see `pace` in `src/scene/choreography.ts`. Every scene is drawn once behind the loader, so nothing has to compile in the middle of a flight.

## Change things

| What | Where |
| --- | --- |
| Every word, the two projects, social links | `src/content.ts` |
| Camera path and waypoints | `src/scene/choreography.ts` |
| Sky, fog and light for each part of the scroll | `src/scene/palette.ts` |
| Dragon flight paths, scales, mane, whiskers | `src/scene/dragon/dragon.ts` |
| House | `src/scene/house.ts` |
| Sound (all synthesised, starts only on click) | `src/audio/sound.ts` |

The social links go to the front pages of Instagram, X and YouTube until you put real ones in.

## Rebuild the Blender assets

The dragon's head and legs, the mountains, the pines and the lantern light on the house are made by scripts in `blender/` and saved in `src/assets/`. You only need this if you change them.

```sh
python3.13 -m venv .bl && .bl/bin/pip install bpy pillow scipy scikit-image
B=.bl/bin/python H=/tmp/house

$B blender/build_dragon.py leg  src/assets 0.010  0.022 5200  1024
$B blender/build_dragon.py head src/assets 0.0125 0.024 26000 2048
$B blender/build_range.py house src/assets
$B blender/build_range.py lake  src/assets
$B blender/build_pines.py src/assets 512

# a quick clay render of the head or leg, before baking
$B blender/look_head.py /tmp head

# after any change to house.ts, or the light will land on the wrong timbers
node scripts/dump-house.mjs $H && $B blender/bake_house.py $H src/assets
```

## Accessibility and fallbacks

- If the device asks for reduced motion, the page asks once whether to fly or cut between scenes, and shows a Motion switch next to Sound. With Cut, nothing tumbles and scenes change with a short fade.
- Arrow keys, Page Up/Down, Space, Home and End all move through the page. The project drawer traps focus and closes with Escape.
- If WebGL cannot start, a static page with the same content appears.
- On slow machines the render resolution drops by itself.

## Credits

- Blender workflow: [blender-skills](https://github.com/arjun988/blender-skills). Interface checks: UI/UX Pro Max. Both are in `.claude/skills/`.
- 21st.dev, for structure only: [GooseUI Step Progress](https://21st.dev/@goosen-x/components/gooseui-step-progress), [Signal Bars](https://21st.dev/@elements-/components/loader-signal-bars), [glass drawer](https://21st.dev/@ai2/components/ai2-drawer-styled).
- Type: Host Grotesk, IBM Plex Mono and a subset of Yuji Syuku, all under the SIL Open Font License (`src/fonts/OFL-YujiSyuku.txt`).
