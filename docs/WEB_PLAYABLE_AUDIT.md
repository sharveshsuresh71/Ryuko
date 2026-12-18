# RYUKO — Web Playability Audit

**Repository:** `sharveshsuresh71/Ryuko`  
**Audited base:** `main` at `e1c6e52f266e4c1677399a4f769ac08d09cfe26d`  
**Date:** 2026-12-18  
**Target:** Standalone desktop and mobile browser build

## Executive summary

RYUKO is an existing Vite + TypeScript + Three.js game built around the Summer Engine bridge. It is already a web-rendered 3D project; it is not a Godot export and does not need to be replaced with a different engine. The existing valley, terrain, water, vegetation, GLB assets, player controller and browser render loop should remain the foundation.

The merged startup/player repairs make the app build and start, and add a visible player avatar. Those checks do **not** prove that the game has a complete gameplay loop. This audit found that the original combat wiring was incomplete: the boss placeholder was not added to the scene, the weapon mesh was not attached to the player, and swing input never applied damage to a target. The browser also had no in-game health/objective UI or touch movement controls.

PR #5 adds a first playable browser encounter using the existing beast GLB, an objective/health HUD, katana hit detection, enemy pursuit and attacks, defeat/respawn flow, and touch controls. It deliberately reuses the current world and assets.

## Existing project architecture

- **Runtime:** Vite, TypeScript, Three.js 0.172, Bun.
- **Bootstrap:** `src/main.ts`.
- **World:** `src/valley.ts`, `src/mountains.ts`, `src/water.ts`, `src/grass.ts`, plus procedural props and scatter systems.
- **Player:** `src/player.ts`; camera-driven controller with terrain collision, jumping, sprinting, swimming, mouse capture and keyboard input.
- **Models:** `src/models.ts`; GLTFLoader and cached GLB models.
- **Audio:** `src/sound.ts`.
- **Editor/browser bridge:** `.summer/bridge/*`, with a standalone renderer loop in `src/main.ts`.
- **Hosting:** Vercel project homepage currently configured as `https://ryuko-murex.vercel.app`; `vite.config.ts` uses relative base paths for webzip compatibility.

## Existing content and assets

The tracked source tree contains 164 non-dependency paths. The project includes the procedural valley and environment systems, a black-horse asset, and public GLB assets for samurai, beast, snake, rocks, grass, bamboo, lanterns and other environment props. The main scene also creates a procedural giant-snake set piece.

The current level data is a small starter level, not a completed open-world campaign. The named regions and full story ambition should be treated as planned content until each region, mission and boss is present and tested in the actual browser build.

## Defects found in the original gameplay wiring

1. The original `BossFight` constructed a red box placeholder but did not add it to the scene or connect it to the player's attack.
2. The original `Weapon` mesh was created but was not attached to the player avatar or scene.
3. Pointer input only started a swing animation; it did not check a target and apply damage.
4. The boss health state therefore had no player-facing combat path.
5. There was no player health bar, enemy health bar, mission objective or defeat/respawn feedback in the standalone page.
6. The player controller supported keyboard and pointer-look input, but there were no on-screen mobile movement/action controls.
7. Several plugin ports are partial, placeholders, test-only or disconnected from the actual gameplay path. The existing plugin verification report is the detailed evidence source; plugin names must not be presented as proof that the original upstream plugin functionality is implemented.

## Browser-playable slice added in PR #5

- Adds `src/webPlayable.ts` and connects it to the existing render loop.
- Displays RYUKO title, vitality, enemy health, current objective and desktop control hints.
- Uses the already-present beast GLB as a live enemy in the existing valley.
- Enemy pursues the player, attacks at close range, and has a cooldown.
- Katana attacks can damage the enemy when the player is close and facing it.
- Enemy defeat ends the first hunt objective; player defeat triggers a reset/respawn with reduced health.
- Adds mobile touch buttons for WASD movement, jump, sprint, interact and attack; the existing pointer-drag look remains available on touch devices.
- No separate demo world or replacement engine is introduced.

## Verification status

The previous merged repairs passed TypeScript, production build, required model-asset checks and a production-preview HTTP smoke test. These are build/serving checks only.

PR #5 has its own GitHub Actions run. A successful run will prove typecheck/build/asset serving, but **not** interactive gameplay. A real browser playtest is still required to verify: model rendering, pointer lock and mouse look, keyboard movement, touch movement, enemy pursuit, hits, player damage, defeat, respawn, and performance on the deployed Vercel URL.

## Remaining work for a complete game

### P0 — validate the playable browser slice
- Complete a real desktop browser playtest and a touch-device viewport test.
- Check the deployed Vercel build and verify all GLB/audio requests return successfully.
- Check runtime console errors, frame pacing, camera clipping and enemy/world collision.

### P1 — make the vertical slice production quality
- Replace temporary combat sword geometry with a properly attached/animated katana.
- Add parry, dodge, block, hit reactions, stagger, telegraphed enemy attacks and boss phases.
- Add proper animation state handling for the samurai and beast rigs.
- Add a title/pause/settings screen, audio settings, control remapping and persistent checkpoint.
- Add mission trigger and quest-state persistence instead of a single hard-coded encounter.

### P2 — expand the campaign
- Implement the authored regions, mission progression, NPC dialogue branching, boss encounters, horse mounting and save/load.
- Connect navigation and enemy AI to actual gameplay rather than leaving plugin ports as isolated demos.
- Only advertise multiplayer, procedural exports, volumetric clouds, full A* navigation or auto-rigging after their real implementations are integrated and runtime-tested.

## Quality bar

A passing build is necessary but not sufficient. A release candidate must be launched in a real browser, controlled by keyboard and touch, played through the first encounter, and checked for console/network errors. No claim of a complete AAA game or fully verified browser playtest should be made until those checks are done.
