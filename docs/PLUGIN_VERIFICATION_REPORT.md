# Ryuko — Plugin & Model Verification Report

**Project:** Summer Engine (Vite + Three.js + bun), `C:\Users\sweth\SummerProjects\untitled-game`
**Date:** December 18, 2026
**Scope:** Independent runtime verification of all 24 plugin ports in `src/plugins/`, the GLB model pipeline (`src/models.ts`), and the scatter code (`src/scatter.ts`), plus performance measurement. Supersedes the status claims in `docs/PLUGIN_INTEGRATION_REPORT.md` (corrections appended there).

**Method:** Every claim below was tested in a live browser session against the running dev server, using a debug handle (`window.__ryuko`, 32 entries) that exposes every plugin instance, the scene, camera, renderer and player. Tests were executed as real page-side scripts: scene-graph traversal, direct API calls, synthetic keyboard input, WebSocket relays, `requestAnimationFrame` frame timing, and Resource Timing. A clean TypeScript build was treated as **not** evidence of working behaviour.

**Environment for measurements:** Windows (win32), in-app Chromium browser, Vite dev server at `http://127.0.0.1:5174`, viewport 494×622 CSS px @ devicePixelRatio 1.25, unminified dev build, GPU class not identified (shared/virtualised). Numbers are from this machine and this window size only.

## Classification legend

- `IMPLEMENTED` — code exists and behaves as described, verified by direct test.
- `INITIALIZED` — instantiated and configured, but not exercised by tests.
- `IN_USE` — called from the game loop or game flow.
- `RUNTIME_VERIFIED` — behaviour proven by a runtime test (this report).
- `PARTIAL` — works, but materially simplified vs the source repo or the old report's claims.
- `PLACEHOLDER` — stub/fake behaviour; does not do what its name/source repo implies.
- `BLOCKED` — cannot be tested or used in the current setup (missing server, missing data).

---

## 1. Summary of what is real

**Genuinely working and verified in the running game:**
- The 3 character GLBs load, render with PBR materials/textures, and **collide with the player end-to-end** (player walked into the samurai and stopped at 0.88 m = its 0.6 m radius + 0.28 m player radius).
- Procedural world rendering: valley, lake, boat, mountains, sky, clouds plane, ocean plane, river mesh, scattered rocks/plants (180 instances), procedural trees (25), bamboo (40 clumps), flowers, lanterns.
- Debug overlay with a **live, correct FPS counter** (matches an independent rAF measurement within 2%).
- Dialogue UI renders lines and choice buttons; clicking a choice ends the dialogue.
- Cinematic sequence playback drives the camera (position + FOV) and completes.
- Camera shake displaces the camera (measured 0.384 m peak).
- Terrain height edit/query API works (`setHeight` 0→5, brush +2 with falloff).
- Navmesh walkable-point generation from a terrain mesh (1,155 points).
- ECS create/component/system-query/update/destroy verified.
- **Two-client multiplayer message sync verified** through a test relay (spawn, move, lethal hit, disconnect).
- Performance: **146.8 FPS avg (6.81 ms), p95 7.0 ms, 124 draw calls, 604k triangles, 133 MB heap** after fixes (see §6).

**Not real (despite earlier claims):** volumetric clouds (it is a 2D fbm plane), FFT ocean (3 summed sines), Bridson scatter in the game flow (random polar sampling; the real Bridson code in `src/scatter.ts` is unused), true A* pathfinding (nearest-endpoint "path"), CSG booleans (second operand ignored), GLB export (returns base64 `"placeholder"`), auto-rigging skinning (bones without skin weights), eye tracking (camera-direction heuristic), Godot MCP bridge (no server, invented protocol), and several plugins that render into detached scenes or are inert in the game flow.

---

## 2. Per-plugin verification

Statuses use the legend above. "In game flow" = called/updated from `src/main.ts` gameplay path.

| # | Plugin file | Source repo | Status | In game flow |
|---|-------------|-------------|--------|--------------|
| 1 | `scatter.ts` (ProtonScatter) | proton_scatter | PARTIAL | yes (3 presets) |
| 2 | `phantomCamera.ts` | phantom-camera | PARTIAL | yes |
| 3 | `clouds.ts` | SunshineClouds2 | PARTIAL | yes |
| 4 | `waterways.ts` | Waterways | PARTIAL | yes |
| 5 | `dialogic.ts` | dialogic | PARTIAL | yes (intro dialogue) |
| 6 | `spatialGardener.ts` | — | PARTIAL | yes (40 clumps) |
| 7 | `jigglebones.ts` | GodotGrass/jigglebones | PLACEHOLDER | update() only, inert |
| 8 | `cosmoTreeGen.ts` | cosmo_tree_gen | PARTIAL | yes (25 trees) |
| 9 | `terrain3d.ts` | Terrain3D | PARTIAL | yes (sunk below world) |
| 10 | `netfox.ts` | netfox | RUNTIME_VERIFIED (net layer) / PLACEHOLDER (in game) | flush() only |
| 11 | `imguiDebug.ts` | imgui-godot | PARTIAL | yes |
| 12 | `oceanWaves.ts` | GodotOceanWaves | PARTIAL | yes |
| 13 | `grassSystem.ts` | GodotGrass | PARTIAL | yes |
| 14 | `uniRig.ts` | UniRig | PLACEHOLDER (tool-verified) | no |
| 15 | `recastNavigation.ts` | recastnavigation | PARTIAL | no (test-only use) |
| 16 | `limboAI.ts` | limboai | PARTIAL | yes (ticks, no transitions) |
| 17 | `makeTheFilm.ts` | make-the-film | PARTIAL | update only; no sequences in flow |
| 18 | `mapAnything.ts` | map-anything | PLACEHOLDER (tool-verified) | no |
| 19 | `scultaModeling.ts` | sculta | PLACEHOLDER (tool-verified) | no |
| 20 | `gameFactory.ts` | GameFactory-3A | PLACEHOLDER | no |
| 21 | `godotMCP.ts` | godot-mcp | BLOCKED | no |
| 22 | `jolteon.ts` | Jolteon | PARTIAL (working ECS; unused) | no |
| 23 | `boneyard.ts` | boneyard | PLACEHOLDER | no |
| 24 | `cyclops.ts` | cyclops | PLACEHOLDER | update() each frame |
| 25 | `meshOptimizer.ts` | meshoptimizer | PARTIAL (tool-verified) | no |
| 26 | `skills.ts` | skills | PLACEHOLDER | not imported by main.ts |
| — | `src/models.ts` | — | IMPLEMENTED | yes |
| — | `src/scatter.ts` | proton_scatter (Bridson) | IMPLEMENTED but unused | no |

### Details and evidence

**1. scatter (ProtonScatter port).** `scatterPreset()` places instances by uniform random polar sampling around a **hardcoded origin** ("center will be set by caller" is never implemented), with min-distance checked against all previously placed instances only. Verified: 180 instances in scene (`arena_rocks_0..49`, `forest_plants_0..99`), GLB props loaded, scale/rotation varied, names correct. **Defect demonstrated:** the third preset (`village_decor`, 30 lanterns) placed **0/30** — its 300 random attempts were all rejected because 150 instances already crowd the same origin area. `src/scatter.ts` contains a genuine seeded Bridson Poisson-disk implementation (grid + neighbour search) which is exposed via `__ryuko` but **not used** by the game flow.

**2. phantomCamera.** Shake verified: `shakeCamera(0.6, 0.5)` displaced the camera up to 0.384 m over ~20 frames, decaying to rest. **Fixed during verification:** the dead-zone follow unconditionally called `camera.lookAt(player+2.5)` and lerped the camera every frame, fighting the host player controller (camera pointed at the sky, dir `[0, 0.90, -0.43]`). Follow is now opt-in (`follow: false` default); with it disabled the host controller owns the transform and shake remains additive. Noise drift only applies when follow is on.

**3. clouds.** Renders as a sky plane with animated fbm (uniform `time` advanced 33.47→33.59 between samples; mesh `sunshine_clouds` visible in screenshots). **Shader fixed during verification** (`hash(vec3)` returned `fract(sin(vec3))` — type error; replaced with a scalar-mix hash). Not volumetric: no raymarch, no depth, no lighting integration. Old report's "volumetric cloud rendering" is false.

**4. waterways.** River mesh `waterway_river` present with animated flow shader (`time` 107.09→107.47). Geometry is index-sampled polyline extrusion with a scrolling noise shader — no bezier curves, no baked depth/flow maps as in the source addon.

**5. dialogic.** Intro dialogue renders (speaker line + 2 choice buttons observed). Clicking "I accept the quest" ended the dialogue (`isDialogueActive()` true→false). **Defect:** `getTreeById()` always returns null, so choices cannot branch to other trees — every choice dead-ends; dialogue is not connected to gameplay events (quest state, triggers). UI uses unescaped `innerHTML`.

**6. spatialGardener.** 40 bamboo clumps placed and rendered (80 meshes in scene after attaching its scene — see §5 fix F). Placement is centre/radius sampling with scale range and random rotation; there is no raycast "painting" brush, no normal-aligned terrain painting as the name implies.

**7. jigglebones.** `update(dt, velocity)` is called each frame but main.ts always passes a **zero** velocity vector, and no bones are registered in the game flow (`setupJigglebones()` finds no sword bones on the static GLB placement). The spring model is an unsigned scalar that overwrites bone quaternions. Inert in play.

**8. cosmoTreeGen.** 25 trees (15 pine + 10 maple) generated and, after fixes, rendered. Each tree = trunk cylinder + crown cone + ~240 individual leaf plane meshes **each with its own material** → 6,050 meshes / 4,245 draw calls / 4.1 FPS before the merge fix (§5 fix F); after merging leaves per tree: 75 meshes, trees visible in screenshots. Procedural primitives only — not a real tree generator (no L-systems, no bark/branch geometry).

**9. terrain3d.** Editing API verified live: `getHeight(10,10)` 0 → `setHeight(...,5)` → 5; `brushHeight(0,0,5,+2)` → 4. **Fixed during verification:** the mesh was rotated twice (geometry `rotateX(-π/2)` **and** `mesh.rotation.x=-π/2`), standing the plane vertical and breaking height writes; resolution math was off-by-one; brush applied an unexplained `*0.1`. After fixes the plane stood horizontal — which made the 200×200 m demo terrain cover the authored valley world, so it is now sunk to `y=-4` in main.ts. The game's actual ground remains `valley.ground()`; terrain3d is a parallel demo surface, not the playable terrain.

**10. netfox.** Network layer **RUNTIME_VERIFIED** with two independent browser clients through a purpose-built test relay (`ws://localhost:8080`, Bun, broadcast): client A `sendSpawn(2,2.5,4)` + two `sendMove`s; client B received the spawn event, both move events, and its `PlayerState` for A ended at `(4.5, 2.5, 6.5)` anim `walk` hp 100. Lethal `sendHit` removed the player; `disconnect()` closed cleanly. Single-client self-echo also verified the full serialize→WS→parse→state path. **In game flow it is a PLACEHOLDER:** `netfox.connect()` is commented out in main.ts, no remote avatars are spawned from `onPlayerSpawn`, and the port has none of the source plugin's tick-sync, rollback or interpolation. `'attack'` messages are unhandled on receive.

**11. imguiDebug.** DOM imitation of ImGui. **Fixed during verification:** `render()` rebuilt `innerHTML` each frame and detached the FPS element, freezing the counter at `FPS: 0`. After re-attaching, the overlay shows live values that match independent measurement (145 vs 146.8 measured). **Limitation:** all sliders/toggles (`player_speed`, `camera_shake`, `cloud_coverage`, `god_mode`, `debug_collisions`) are registered **without `onChange`**, so they are display-only — moving them changes nothing in the game.

**12. oceanWaves.** Ocean plane renders (32,768 triangles, animated `time` uniform 111.35→111.73). **Shader fixed during verification** (GLSL template had lost its newlines, so `//` comments swallowed the code). Wave model is 3 summed sine/cosine terms in the vertex shader — no FFT spectrum, no Gerstner waves, no shoreline foam integration beyond a crest term.

**13. grassSystem.** 500 grass quads render with an animated wind shader (`time` advanced between samples). **Shader fixed during verification** (same newline-loss breakage). Known geometry defect from audit, still present: blades are flat quads laid horizontal by `rotateX(-π/2)`; the visually dominant grass in screenshots is the base game's own `createGrass()`, not this system.

**14. uniRig.** Tool-verified only: `autoRig()` on a test mesh produced an 18-bone `Skeleton` and `createAnimationClip()` produced 28 keyframe tracks (duration 1 s). **No skinning:** bones are not bound to a `SkinnedMesh` (no skin indices/weights), so clips cannot deform geometry; `autoRig` is never called in the game flow. Old report's "skinning weight binding" is false.

**15. recastNavigation.** `generateNavMesh([terrainClone])` produced **1,155 walkable points** by grid ray sampling (not the source's tile/collider pipeline). `findPath(a, b)` returned a 2-point array (nearest start/end) — **not pathfinding**; no A*, no corridor traversal. Verified live after the terrain orientation fix (before it, 0 walkable points because the mesh stood vertical). Not used by enemies in the game flow.

**16. limboAI.** Real simplified BT core (Selector/Sequence/Condition/Action/Wait). Verified: registered entity ticks 300/300 as `RUNNING`, `reset()` returns to RUNNING, blackboard accessible. **No state transitions observed** in the shipped tree (conditions in main.ts use `Math.random()`; composites reset child index on terminal status). `aiSystem.update(dt)` runs each frame with 1 entity.

**17. makeTheFilm.** Verified live: created a 2-shot sequence, `play()` drove the camera to shot positions and FOV (observed fov 45 = shot 2 while playing), sequence completed and released the camera; `stop()` works; `isPlaying()` correct. The loop calls `makeTheFilm.getCamera().update(dt)` (equivalent to `makeTheFilm.update(dt)`, which no-ops when not playing). **No cinematic is ever triggered in gameplay** — the system is wired but unused.

**18. mapAnything.** Tool-verified with synthetic input: imported 12 coloured points, `generateMeshFromPointCloud()` returned a 12-vertex mesh, PLY export produced 359 bytes. The "reconstruction" connects consecutive point triples — no ball pivoting, no Poisson, no photogrammetry pipeline. Earlier crash (`color: null` → `Cannot read properties of null (reading 'r')`) is a real robustness bug: null-colour points throw.

**19. scultaModeling.** Tool-verified: primitives create correct vertex counts (box 24, sphere 63). **Defects demonstrated:** `union('box','sphere')` returned 24 verts (second operand ignored); `subdivide(box, 1)` returned 24 verts (no subdivision); `shell()` returned same vertex count; `exportGLB()` returns the base64 string `cGxhY2Vob2xkZXI=` = `"placeholder"`. Not a CSG/modeling tool.

**20. gameFactory.** Tool-verified: asset registry works (`addAsset`, `getAssetCount`=1); `build()` returns `{ success: true, outputPath: './build/Ryuko_v1.0.0_web' }` from an in-memory `setTimeout` — no files are produced. Build simulation only.

**21. godotMCP.** **BLOCKED:** no MCP server exists at `127.0.0.1:8787`; `isConnectedNow()` false; `scanScene()` returned nothing usable. The command set in the port does not match any real godot-mcp protocol (invented). Untestable without a server.

**22. jolteon.** ECS verified live: `createEntity()` (id 1), `addComponent`, `registerSystem`, `update()` invokes the system with matched entities, component data mutated through `entity.components` Map (hp 100→90 over two ticks), `destroyEntity` true, count back to 0. Note: the original Jolteon repo is unrelated to ECS (the port is a generic ECS, not a port of that repo's functionality). Unused in game flow.

**23. boneyard.** `BoneTool` was constructed with an **empty** `THREE.Skeleton([])`; `getSkeletonInfo()` returned `{bones: [], name: 'unnamed'}`. No bones are indexed in the game flow; the 2-bone IK is an approximate analytic solver. Unrelated to the boneyard-js source repo's purpose.

**24. cyclops.** `update()` runs each frame; gaze history accumulated 30 samples; gaze direction tracks the camera. It is a camera-direction heuristic with an attention-cone check — no eye-tracking input, no calibration hardware path. `getGazeData().origin` was null in tests.

**25. meshOptimizer.** Tool-verified: `simplifyMesh(targetRatio 0.5)` reduced a 24,576-index terrain mesh to 12,339 (ratio 0.502); `mergeMeshes([a,b])` produced 8,450 verts. The decimation **discards random triangles** (not quadric error metrics), which visibly destroys topology on complex meshes; unused in game flow.

**26. skills.** RPG skill-tree module invented for this project (unrelated to its source repo); contains a `canUnlockSkill` prerequisite bypass; **not imported by main.ts** at all. Dead code.

**27. `src/models.ts` (GLB pipeline).** IMPLEMENTED. See §3.

**28. `src/scatter.ts`.** IMPLEMENTED (real seeded Bridson Poisson disk with grid acceleration) but **unused** by the game flow — only exposed via `__ryuko`. Verified callable (100 points within ±50 bounds, min-distance respected).

---

## 3. GLB model verification (`src/models.ts`)

Loaded at runtime via `GLTFLoader`, cached, cloned per instance, placed by `placeModels()`. Verified in the live scene:

| Model | Scene name | Pos (x,y,z) | Measured size (m) | Meshes | Skinned | Verts | Materials/textures | Animation clips |
|-------|-----------|-------------|-------------------|--------|---------|-------|--------------------|------------------|
| samurai.glb (34.6 MB) | `samurai-0` | 4, 1.80, 6 | 0.16 × 1.00 × 0.94 | 1 | 0 | 512,151 | MeshStandard + map + normal | 0 |
| beast.glb (17.5 MB) | `beast-1` | 12, 0, -8 → ground | 2.17 × 1.24 × 1.18 | 3 | 0 | 185,029 | MeshStandard + map + normal | 0 |
| snake.glb (26.1 MB) | `snake-2` | -6, 0, 10 → ground | 15.75 × 1.62 × 8.51 | 8 | 8 | 29,691 | MeshStandard + normal ×8 | 0 (50 bones present) |

- **Materials/textures:** PBR `MeshStandardMaterial` with base-color and normal maps present on all three (21 textures in renderer memory at boot). Verified by traversal, not assumed.
- **Scale:** raw GLB scale, unmodified. The samurai is ~1 m tall and 0.16 m wide (toy-like), the snake is ~15.7 m across. These are the source files' own proportions; nothing in the pipeline rescales them. Flagged for a design decision, not "fixed".
- **Transforms:** position/yaw from `levels/main.level.json`; y now taken from `valley.ground(x,z)` (fix G — previously hardcoded 0, which buried the models ~1.8–2.5 m under the valley floor).
- **Collision:** `modelBlocks()` = 2D distance vs hardcoded radii (samurai 0.6, beast, snake) + vertical overlap against placed y. **End-to-end verified:** synthetic `KeyW` held for 2 s walked the player 2.62 m from (4, 9.5) toward the samurai and stopped it at z=6.89 — 0.88 m from centre, exactly `modelRadius(0.6) + playerRadius(0.28)`. Direct probes on the live module instance return true at each model position with realistic feet/eye heights and false in open ground. (Note: a bare `import('/src/models.ts')` from a dev console can hit a stale HMR duplicate with empty `placedInstances`; always probe via the same specifier the app uses.)
- **Animations:** none wired. No `AnimationMixer` anywhere; the snake's 8 skinned meshes and 50 bones are never posed or played. Models are static props.
- **Props:** 6 `ryuko_*.glb` props copied into `public/assets/models` (they were referenced but missing) plus the nature-pack GLBs (`broad_a`, `fir_c`, `rock_c`, `bush_a`, `cattails`) load correctly (7–274 ms each).

---

## 4. Practical test log (requested checks)

| Check | Result |
|-------|--------|
| Load 3 GLBs: materials/textures/scale/transforms | PASS (table above); scale is raw GLB; 0 anim clips |
| Model collision while moving player | PASS (stopped at 0.88 m from samurai centre under held W) |
| LimboAI enemy transitions | PARTIAL — ticks run; no transitions observed (random conditions, terminal-status reset bug) |
| Navmesh generation + enemy path movement | PARTIAL — 1,155 walkable points; `findPath` returns nearest endpoints only; no enemy uses it |
| Terrain height queries / collision | PASS for terrain3d API (0→5, brush +2); playable ground is `valley.ground`, not terrain3d |
| Grass/trees/scatter/water in rendered scene | PASS visually — trees, bamboo, 180 scatter instances, ocean/river/cloud planes all render; grass quads lie flat; village_decor placed 0/30 |
| Camera shake + cinematic transitions | PASS shake (0.384 m); PASS cinematic playback (camera+FOV driven, completes); no cinematic in gameplay |
| Dialogue choices/conditions | PARTIAL — choices render and end dialogue; branching impossible (`getTreeById` null) |
| Two browser clients multiplayer sync | PASS via test relay (spawn/move/hit/death/disconnect observed on client B); no production server, no rollback/tick-sync, not wired into game |
| ECS entity create/update/destroy | PASS (component Map, system query, hp decay, destroy) |
| Dev-time tools (UniRig/Boneyard/Sculta/MapAnything/GameFactory/GodotMCP/MeshOptimizer) | Tested separately in §2 (#14, #18–21, #23, #25): all are tools-with-limits or placeholders; none affect runtime gameplay |

---

## 5. Fixes applied during verification (only demonstrated defects)

- **A. Plugin file recovery (prior session).** 26 plugin files had been collapsed to 2 lines by a bad PowerShell write, commenting out whole modules. Rebuilt with a state-machine splitter; residual parse breakages patched by hand; backups kept outside the project.
- **B. Shader compile fixes.** `clouds.ts` `hash(vec3)` type error (scalar-mix hash replaced `fract(sin(vec3))`); `oceanWaves.ts`/`grassSystem.ts`/`waterways.ts` GLSL template literals had lost newlines (reformatted with real line breaks). Browser console now shows **zero shader errors** (only a favicon 404).
- **C. phantomCamera follow opt-in.** Dead-zone follow was hijacking the host camera (camera aimed at sky). Now `follow: false` by default; shake stays additive.
- **D. terrain3d orientation/math.** Removed double rotation, fixed `resolution` off-by-one, removed stray `*0.1` brush factor; demo plane sunk to y=-4 so it stops covering the authored valley.
- **E. imguiDebug FPS element.** Re-attached after `innerHTML` rebuild; counter now live and accurate.
- **F. Attached detached scenes + tree-leaf merge.** `cosmoTreeGen` and `spatialGardener` wrote into private `THREE.Scene`s (invisible). Attached them; then merged each tree's ~240 leaf meshes into one mesh per tree in main.ts (6,050→75 meshes; 4,245→124 draw calls; 4.1→146.8 FPS).
- **G. Model ground placement.** `models.ts` placed everything at y=0 (models buried under 1.8–2.5 m of valley). Added per-instance `y`, placed on `valley.ground(x,z)`, and vertical overlap now uses the placed y.
- **H. Type hygiene.** `main.ts` type-checks cleanly (no `@ts-nocheck`): `satisfies ModelInstance[]` on spawn list, `BufferGeometryUtils` import for the leaf merge. `bunx tsc --noEmit` exits 0.
- **I. Missing prop GLBs.** Copied 6 `ryuko_*.glb` files into `public/assets/models` (referenced by scatter presets but absent).

Not fixed (reported instead, per scope rules): dialogue branching, slider wiring, scatter centre starvation, grass blade orientation, GLB animation playback, recast A*, sculta/MapAnything/GameFactory fakes, cyclops/boneyard/jigglebones inertness.

---

## 6. Performance measurements

All numbers from the in-app Chromium session, viewport 494×622 @ dpr 1.25, dev build.

| Metric | Before fixes (regression) | After fixes |
|--------|---------------------------|-------------|
| Avg frame time | 241.2 ms | **6.81 ms** |
| FPS | 4.1 | **146.8** (uncapped; earlier vsync-locked session measured 59.5 @ 16.8 ms) |
| p95 / max frame | — / 430.4 ms | **7.0 / 7.1 ms** |
| Draw calls | 4,245 | **124** |
| Triangles rendered | 590,929 | 604,622 |
| Geometries / textures | 3,399 / 30 | 86 / 25 |
| JS heap | 185.8 MB | 133.3 MB |

- The 4 FPS regression was caused by unmerged cosmo-tree leaves (fix F); the merge removed it without hiding the trees.
- The ImGui FPS overlay agrees with independent `requestAnimationFrame` timing (145 vs 146.8), so the on-screen number can be trusted.
- **Page load:** DOMContentLoaded 6.19 s (unminified dev server). GLB fetch/decode times this session: samurai.glb 34.6 MB / 26.6 s (disk-bound outlier), beast.glb 17.5 MB / 2.3 s, snake.glb 26.1 MB / 2.6 s, props 8–544 KB / 7–274 ms. Expect high variance; a production build with compressed textures would change these materially.
- Caveats: small test viewport; single player; no shadow-pass stress beyond what runs; GPU class unknown. Do not read these as console-grade numbers.

---

## 7. Failed / blocked tests

- **godotMCP:** BLOCKED — no MCP server at 127.0.0.1:8787 to connect to; protocol in the port is invented.
- **Multiplayer in game flow:** not testable as shipped — `connect()` commented out, no server in repo, no remote avatars. Verified only via the synthetic test relay.
- **Dialogue branching:** untestable — `getTreeById()` returns null for every id.
- **GLB animation:** no clips exist in the three files' scene graphs as loaded (0 animations); snake has a skeleton but nothing plays it.
- **village_decor scatter:** 0/30 placed — demonstrated defect, reported not "fixed" (would change placement design).

---

## 8. Missing features & recommended next steps

1. **Wire the debug sliders** to real parameters (`player_speed`, `camera_shake`, `cloud_coverage`) via `onChange`; they are display-only today.
2. **Dialogue:** give trees real ids so `getTreeById` resolves; branch choices; escape HTML; trigger from gameplay (quest accept, area enter).
3. **Scatter:** pass per-preset centres (fix the origin starvation that zeroed village_decor) and use the real Bridson sampler in `src/scatter.ts` for placement quality.
4. **Grass:** fix blade orientation (instanced billboards with a proper up axis) or drop the system in favour of the base-game grass.
5. **Character animation:** add `AnimationMixer` playback for samurai/beast/snake (author or extract clips; snake already has 50 bones + skinned meshes).
6. **Pathfinding:** implement A* over the recast walkable graph and drive LimboAI chase actions along it; fix composite node terminal-status resets so BTs can transition.
7. **Decide the fate of dev-scope tools** (UniRig skinning, Sculta CSG, MapAnything, GameFactory, GodotMCP, Jolteon, Boneyard, Cyclops, skills): either implement for real against their source repos or mark them dev-only and stop updating them every frame (cyclops `update()` per frame is pure waste today).
8. **Performance headroom:** 604k triangles is fine at this viewport; if the window grows, merge gardener bamboo per clump and add LOD/frustum culling for the forest.
9. **Honesty guard:** treat `docs/PLUGIN_INTEGRATION_REPORT.md` claims as historical until each line is re-verified against this report's statuses.