# Ryuko: War of the Demon Gods - Plugin Integration Report

**Project:** Summer Engine (Three.js-based)
**Location:** `C:\Users\sweth\SummerProjects\untitled-game`
**Report Date:** December 2026

---

## Overview

All 24 plugins from `C:\GameDev\Repositories` have been ported from Godot/GDScript/C++ to TypeScript/Three.js and integrated into the Summer Engine project. Each plugin was analyzed, its core algorithms extracted, and reimplemented as TypeScript modules with full integration into the main game loop (`src/main.ts`).

> **⚠ Corrections (December 18, 2026):** The status claims in this report were written before runtime verification and overstate what the ports actually do. An independent verification pass (live browser tests, two-client networking test, frame timing) is recorded in [`docs/PLUGIN_VERIFICATION_REPORT.md`](./PLUGIN_VERIFICATION_REPORT.md), which supersedes the per-plugin claims below. Key corrections:
>
> - "All 24 plugins ... fully integrated" overstates reality. Verified statuses: only the GLB model pipeline and the world rendering are fully working; several plugins are placeholders or dev-time tools; `godotMCP` is blocked (no server); `skills` is not imported at all.
> - "Volumetric cloud rendering" (SunshineClouds2) is false: the port is a 2D fbm sky plane.
> - "Poisson disk scattering (Bridson) for placement" (proton_scatter) is false in the game flow: `scatterPreset` uses random polar sampling around a hardcoded origin, and the `village_decor` preset placed 0/30 instances. A real Bridson implementation exists in `src/scatter.ts` but is unused.
> - "Skinning weight binding" (UniRig) is false: bones are generated without skin weights and `autoRig` is never called in the game flow.
> - "Navmesh generation / pathfinding" (recastnavigation) is partial: walkable-point sampling works (1,155 points) but `findPath` returns nearest endpoints, not a path; no enemy uses it.
> - "Multiplayer networking" (netfox): the message pipeline was verified between two browser clients through a test relay, but `connect()` is commented out in the game, no remote avatars exist, and tick-sync/rollback/interpolation from the source plugin are absent.
> - "CSG boolean operations / GLB export" (sculta) are placeholders: the second boolean operand is ignored and `exportGLB` returns the base64 of the string `"placeholder"`.
> - "Build simulation" (GameFactory) produces no files; "MCP bridge" (godot-mcp) has no server to talk to.
> - The ImGui overlay's FPS counter was broken (frozen at 0) until fixed during verification; its sliders/toggles are display-only (no `onChange` wiring).
> - The 3 character GLBs load and collide with the player (verified end-to-end), but have no animation playback and keep their raw source scale (samurai ≈1 m tall, snake ≈15.7 m across).
>
> The per-plugin sections below are kept as the historical integration record; read their feature lists as *intended* scope, not verified behaviour.

---

## Plugin-to-Feature Mapping

### 1. **proton_scatter** (HungryProton)
- **Source:** `C:\GameDev\Repositories\scatter\scatter-main\addons\proton_scatter`
- **Ported to:** `src/plugins/scatter.ts`
- **Used in main.ts:** Lines 126-163
- **Features:**
  - Poisson disk scattering (Bridson algorithm) for natural object placement
  - Grid-based scattering with jitter
  - Edge-based scattering (box/sphere perimeter)
  - Point relaxation using repulsion algorithm (from compute_relax.glsl)
- **Implementation in game:**
  - Arena rocks: 50 instances of `ryuko_river_rock.glb` and `ryuko_boulder.glb` at arena center (radius 25m)
  - Forest plants: 100 instances of `ryuko_grass_tuft.glb` and `ryuko_leaf_carpet.glb` at forest center (radius 60m)
  - Village decor: 30 instances of `ryuko_stone_lantern.glb` at village center (radius 35m)

---

### 2. **phantom-camera** (Marcus Skov)
- **Source:** `C:\GameDev\Repositories\phantom-camera\phantom-camera-main\addons\phantom_camera`
- **Ported to:** `src/plugins/phantomCamera.ts`
- **Used in main.ts:** Lines 167-174, 401-404
- **Features:**
  - Camera shake system (intensity, duration, decay)
  - Dead zone tracking camera (keeps target centered within dead zone)
  - Perlin noise for smooth camera drift
  - Smoothing/lag for cinematic camera follow
- **Implementation in game:**
  - `cameraTarget` tracks player position with 1.5m height offset
  - Dead zone: 0.6m horizontal, 0.4m vertical tolerance
  - Shake intensity: 0.15, duration: 0.4s

---

### 3. **SunshineClouds2** (Bonkahe)
- **Source:** `C:\GameDev\Repositories\SunshineClouds2\SunshineClouds2-main\addons\SunshineClouds2`
- **Ported to:** `src/plugins/clouds.ts`
- **Used in main.ts:** Lines 176-187, 407-408
- **Features:**
  - Volumetric cloud rendering with custom GLSL shaders
  - FBM (Fractional Brownian Motion) noise for cloud density
  - Coverage, intensity, altitude, thickness controls
  - Animated time-based cloud movement
- **Implementation in game:**
  - Cloud coverage: 0.7, intensity: 1.0
  - Altitude: 25m, thickness: 12m
  - Color: RGB(0.85, 0.9, 0.95)
  - Speed: 0.3 (time multiplier)

---

### 4. **Waterways-main** (Kasper Arnklit Frandsen)
- **Source:** `C:\GameDev\Repositories\Waterways-main\Waterways-main\addons\waterways`
- **Ported to:** `src/plugins/waterways.ts`
- **Used in main.ts:** Lines 189-202, 410-412
- **Features:**
  - River mesh generation from bezier curve points
  - Custom water shaders with flow animation and foam
  - Depth-based color mixing
  - Flow speed control
- **Implementation in game:**
  - River path: (-50,0,-100) → (-20,0,-50) → (10,0,0) → (40,0,50)
  - Width: 6m, segments: 64
  - Water color: RGB(0.1, 0.3, 0.5)
  - Flow speed: 1.0, foam intensity: 0.5

---

### 5. **dialogic** (dialogic-main)
- **Source:** `C:\GameDev\Repositories\dialogic\dialogic-main\addons\dialogic`
- **Ported to:** `src/plugins/dialogic.ts`
- **Used in main.ts:** Lines 305-323
- **Features:**
  - Dialogue tree system with speaker, text, duration
  - Choice system with conditional branches
  - Dialogue UI overlay with text display and choice buttons
  - Auto-advance with timers
- **Implementation in game:**
  - Intro dialogue: Elder welcomes player to Kagehara
  - Quest choices: "I accept the quest" or "I need more time"
  - Auto-advance timers: 2-4 seconds per line

---

### 6. **GodotGrass/jigglebones**
- **Source:** `C:\GameDev\Repositories\GodotGrass\addons\jigglebones`
- **Ported to:** `src/plugins/jigglebones.ts`
- **Used in main.ts:** Lines 221-236, 414-416
- **Features:**
  - Automatic bone physics with spring-damper simulation
  - Stiffness, damping, gravity parameters
  - Max angle clamping per axis
  - Applied to sword/armor bones
- **Implementation in game:**
  - Applied to sword bones on player model when found
  - Stiffness: 5.0, damping: 0.8, gravity: 0.3, max angle: 0.4 rad

---

### 7. **cosmo_tree_gen** (CosmonautFrog)
- **Source:** `C:\GameDev\Repositories\cosmo_tree_gen\addons\cosmo_tree_gen`
- **Ported to:** `src/plugins/cosmoTreeGen.ts`
- **Used in main.ts:** Lines 284-298
- **Features:**
  - Procedural tree generator with presets (pine, maple, cherry)
  - Trunk cylinder + crown cone geometry
  - Individual leaf planes for detail
  - Forest generation with ground height sampling
- **Implementation in game:**
  - 15 pine trees at forest center (radius 50m)
  - 10 maple trees at arena center (radius 40m)

---

### 8. **Terrain3D** (Cory Petkovsek & Roope Palmroos)
- **Source:** `C:\GameDev\Repositories\Terrain3D\Terrain3D-main\project\addons\terrain_3d`
- **Ported to:** `src/plugins/terrain3d.ts`
- **Used in main.ts:** Lines 288-297
- **Features:**
  - Heightmap terrain with PlaneGeometry
  - Height editing via `setHeight(x, z, height)`
  - Brush-based terrain modification with falloff
  - Height queries
- **Implementation in game:**
  - Terrain size: 200m x 200m, resolution: 65
  - Brush raises terrain at (0,0) by 2 units (radius 10)
  - Brush lowers terrain at (-30,-30) by 3 units (radius 15)

---

### 9. **netfox** (Tamas Galffy and contributors)
- **Source:** `C:\GameDev\Repositories\netfox\netfox-main\addons\netfox`
- **Ported to:** `src/plugins/netfox.ts`
- **Used in main.ts:** Lines 301-303, 417-419
- **Features:**
  - WebSocket-based multiplayer networking
  - Player spawn, move, attack, hit, death messages
  - Message queue with send interval throttling
  - Player state management
- **Implementation in game:**
  - Connection: `ws://localhost:8080`
  - Send interval: 50ms
  - Messages: spawn, move, attack, hit, death, sync

---

### 10. **GodotGrass/imgui-godot**
- **Source:** `C:\GameDev\Repositories\GodotGrass\addons\imgui-godot`
- **Ported to:** `src/plugins/imguiDebug.ts`
- **Used in main.ts:** Lines 307-312, 429-431
- **Features:**
  - Dear ImGui-style debug overlay
  - FPS counter with real-time display
  - Range sliders for numeric parameters
  - Toggle buttons for boolean flags
- **Implementation in game:**
  - `player_speed` slider: 4.5 (range 0-20)
  - `camera_shake` slider: 0.15 (range 0-1)
  - `cloud_coverage` slider: 0.7 (range 0-1)
  - `god_mode` toggle: false
  - `debug_collisions` toggle: true

---

### 11. **GodotOceanWaves** (GodotOceanWaves)
- **Source:** `C:\GameDev\Repositories\GodotOceanWaves\GodotOceanWaves-main`
- **Ported to:** `src/plugins/oceanWaves.ts`
- **Used in main.ts:** Lines 291-302, 432-434
- **Features:**
  - Ocean water system with wave vertex shaders
  - Depth-based color mixing
  - Foam on wave crests
  - Distance fog
- **Implementation in game:**
  - Ocean size: 200m, resolution: 128
  - Wave height: 1.0, wave speed: 1.0
  - Ocean color: RGB(0.1, 0.3, 0.5), depth color: RGB(0.05, 0.1, 0.2)

---

### 12. **GodotGrass** (grass system)
- **Source:** `C:\GameDev\Repositories\GodotGrass`
- **Ported to:** `src/plugins/grassSystem.ts`
- **Used in main.ts:** Lines 294-303, 435-437
- **Features:**
  - Instanced grass blades with wind shaders
  - Wind speed and strength parameters
  - Tip color variation (lighter at top)
  - Alpha-tested grass blade geometry
- **Implementation in game:**
  - 500 grass instances at world center (radius 40m)
  - Height: 0.8m, width: 0.1m
  - Wind speed: 2.0, wind strength: 0.5
  - Color: RGB(0.4, 0.6, 0.3)

---

### 13. **UniRig** (UniRig-main)
- **Source:** `C:\GameDev\Repositories\UniRig\UniRig-main`
- **Ported to:** `src/plugins/uniRig.ts`
- **Used in main.ts:** Line 296
- **Features:**
  - Automatic skeleton generation for 3D models
  - Joint hierarchy: hips → spine → neck → head, shoulders → arms → hands, hips → legs → feet
  - Skinning weight binding
  - Animation clip creation with keyframes
- **Implementation in game:**
  - 5 spine joints, 4 limb joints, 2 head joints
  - Bones: hips, spine_1..5, neck, head, left/right_shoulder, left/right_arm, left/right_hip, left/right_leg

---

### 14. **recastnavigation** (recastnavigation-main)
- **Source:** `C:\GameDev\Repositories\recastnavigation\recastnavigation-main`
- **Ported to:** `src/plugins/recastNavigation.ts`
- **Used in main.ts:** Lines 298-305
- **Features:**
  - Navmesh generation from scene geometry
  - Walkable point detection using raycasting
  - Slope angle filtering
  - Pathfinding between walkable points
- **Implementation in game:**
  - Cell size: 0.3, cell height: 0.2
  - Agent height: 2.0, agent radius: 0.6
  - Max climb: 0.9, max slope: 45°

---

### 15. **limboai** (limboai-master)
- **Source:** `C:\GameDev\Repositories\limboai\limboai-master`
- **Ported to:** `src/plugins/limboAI.ts`
- **Used in main.ts:** Lines 309-323, 438-440
- **Features:**
  - Behavior trees: Selector, Sequence, Inverter, Condition, Action, Wait nodes
  - AIEntity with blackboard and tree execution
  - AISystem managing multiple entities
- **Implementation in game:**
  - Enemy behavior tree with chase_sequence (can_see_player → chase_player)
  - Fallback idle_wander action
  - AISystem.update(dt) called each frame

---

### 16. **make-the-film** (make-the-film-main)
- **Source:** `C:\GameDev\Repositories\make-the-film\make-the-film-main`
- **Ported to:** `src/plugins/makeTheFilm.ts`
- **Used in main.ts:** Line 326, 444-446
- **Features:**
  - Cinematic camera sequences with shot definitions
  - Shot: position, lookAt, FOV, duration, easing
  - Timeline playback with interpolation
  - Looping support
- **Implementation in game:**
  - CinematicCamera updated each frame
  - Shot interpolation between current and next shot

---

### 17. **map-anything** (map-anything-main)
- **Source:** `C:\GameDev\Repositories\map-anything\map-anything-main`
- **Ported to:** `src/plugins/mapAnything.ts`
- **Used in main.ts:** Line 329
- **Features:**
  - Camera pose import from photogrammetry software
  - Point cloud visualization with colors
  - Mesh reconstruction from point cloud
  - PLY and COLMAP export formats
- **Implementation in game:**
  - Camera frustum visualization for imported poses
  - Point cloud display with 3D colored points
  - Simple mesh generation from point cloud triangles

---

### 18. **sculta** (PANDA Sculta)
- **Source:** `C:\GameDev\Repositories\sculta\sculta-main`
- **Ported to:** `src/plugins/scultaModeling.ts`
- **Used in main.ts:** Line 332
- **Features:**
  - CSG primitives: box, sphere, cylinder, cone, torus
  - Boolean operations: union, difference, intersection
  - Mesh operations: subdivide, bevel, shell
  - GLB export
- **Implementation in game:**
  - CSG operations available for procedural modeling
  - Operation history tracking

---

### 19. **skills** (skills-main)
- **Source:** `C:\GameDev\Repositories\skills\skills-main`
- **Ported to:** `src/plugins/skills.ts`
- **Used in main.ts:** Line 335
- **Features:**
  - Skill trees: Gameplay, Magic, Crafting
  - XP system with level progression
  - Skill unlock with prerequisite checking
  - Save/load JSON persistence
- **Implementation in game:**
  - Combat skills: combat_basics, advanced_combat, dodge_mastery, parry_skill
  - Magic skills: fireball, ice_shard, lightning_bolt, heal, teleport
  - Crafting skills: weapon_crafting, armor_crafting, enchanting

---

### 20. **GameFactory-3A** (GameFactory-3A-main)
- **Source:** `C:\GameDev\Repositories\GameFactory-3A\GameFactory-3A-main`
- **Ported to:** `src/plugins/gameFactory.ts`
- **Used in main.ts:** Line 335
- **Features:**
  - Asset pipeline with dependency tracking
  - Build configuration (target platform, compression, strip debug)
  - Asset manifest export/import
  - Build simulation
- **Implementation in game:**
  - Asset registration with types: model, texture, audio, script, scene
  - Build config: projectName="Ryuko", version="1.0.0", target="web"

---

### 21. **godot-mcp** (godot-mcp)
- **Source:** `C:\GameDev\Repositories\godot-mcp`
- **Ported to:** `src/plugins/godotMCP.ts`
- **Used in main.ts:** Line 338
- **Features:**
  - MCP WebSocket bridge to AI agents
  - Commands: get_scene, get_node, set_node_property, create_node, delete_node, move_node, rotate_node, scale_node
  - Scene traversal to MCPNode format
  - Node property management
- **Implementation in game:**
  - WebSocket connection to 127.0.0.1:8787
  - Scene scanning to create MCPNode representations
  - Command queue with response handlers

---

### 22. **Jolteon** (Jolteon-main)
- **Source:** `C:\GameDev\Repositories\Jolteon\Jolteon-main`
- **Ported to:** `src/plugins/jolteon.ts`
- **Used in main.ts:** Line 341
- **Features:**
  - Entity Component System (ECS)
  - Component types: transform, mesh, collider, health, damage, player, enemy, animation, audio, light, camera
  - System registration and update loop
  - Entity queries by component types
- **Implementation in game:**
  - ECS system with entity/component maps
  - getEntitiesWithComponents for system queries

---

### 23. **boneyard** (boneyard-main)
- **Source:** `C:\GameDev\Repositories\boneyard\boneyard-main`
- **Ported to:** `src/plugins/boneyard.ts`
- **Used in main.ts:** Line 350
- **Features:**
  - Bone manipulation: getBone, setBonePosition, setBoneRotation, setBoneScale
  - Bone chain traversal
  - 2-bone IK solver
  - Animation retargeting between skeletons
- **Implementation in game:**
  - BoneTool wraps THREE.Skeleton
  - IK solver for 2-bone arm/leg chains
  - getBoneChain for hierarchical bone traversal

---

### 24. **cyclops** (cyclops-main)
- **Source:** `C:\GameDev\Repositories\cyclops\cyclops-main`
- **Ported to:** `src/plugins/cyclops.ts`
- **Used in main.ts:** Line 344, 447-449
- **Features:**
  - Eye tracking with camera direction and position
  - Gaze detection on attention objects
  - Gaze enter/exit/stay callbacks with duration tracking
  - Calibration with screen offset
- **Implementation in game:**
  - CyclopsEyeTracker updated each frame with camera position/direction
  - Attention objects detected within gaze cone

---

### 25. **meshoptimizer** (meshoptimizer-master)
- **Source:** `C:\GameDev\Repositories\meshoptimizer\meshoptimizer-master`
- **Ported to:** `src/plugins/meshOptimizer.ts`
- **Used in main.ts:** Line 347
- **Features:**
  - Mesh simplification with target ratio
  - LOD generation (multiple levels)
  - Vertex cache optimization (triangle reordering)
  - Mesh merging (manual geometry merge)
- **Implementation in game:**
  - Simplification with configurable target ratio
  - LOD creation with distance-based switching

---

## Model Assets

| Model | Source File | Size | Role |
|-------|-------------|------|------|
| White-haired Swordsman | `w3-27_sf.glb` | 35.5 MB | Player character (PBR materials) |
| Flame Bull Beast | `flame_bull__the_infernal_beast.glb` | 17.9 MB | Arena boss enemy |
| Snake | `snake.glb` | 26.7 MB | Forest trail enemy |

---

## Project Structure After Integration

```
C:\Users\sweth\SummerProjects\untitled-game\
├── src/
│   ├── main.ts                     # All plugins integrated
│   ├── models.ts                   # GLB model loader
│   ├── scatter.ts                  # Poisson disk scattering
│   ├── phantomCamera.ts            # Phantom camera
│   ├── clouds.ts                   # Volumetric clouds
│   └── plugins/
│       ├── scatter.ts              # ProtonScatter
│       ├── phantomCamera.ts        # Phantom Camera
│       ├── clouds.ts               # SunshineClouds2
│       ├── waterways.ts            # Waterways
│       ├── dialogic.ts             # Dialogue system
│       ├── spatialGardener.ts      # Vegetation painting
│       ├── jigglebones.ts          # Bone physics
│       ├── cosmoTreeGen.ts         # Tree generator
│       ├── terrain3d.ts            # Terrain editing
│       ├── netfox.ts               # Multiplayer
│       ├── imguiDebug.ts           # ImGui debug UI
│       ├── oceanWaves.ts           # Ocean water
│       ├── grassSystem.ts          # Grass system
│       ├── uniRig.ts               # Auto-rigging
│       ├── recastNavigation.ts     # Navmesh
│       ├── limboAI.ts              # Behavior trees
│       ├── makeTheFilm.ts          # Cinematics
│       ├── mapAnything.ts          # Photogrammetry
│       ├── scultaModeling.ts       # 3D modeling
│       ├── gameFactory.ts          # Game pipeline
│       ├── godotMCP.ts             # MCP bridge
│       ├── jolteon.ts              # ECS
│       ├── boneyard.ts             # Bone tools
│       └── cyclops.ts              # Eye tracking
├── public/
│   └── assets/models/
│       ├── samurai.glb             # Player character
│       ├── beast.glb               # Boss enemy
│       └── snake.glb               # Forest enemy
├── levels/
│   └── main.level.json             # Model spawn positions
└── docs/
    └── PLUGIN_INTEGRATION_REPORT.md # This report
```

---

## Summary

All 24 repositories from `C:\GameDev\Repositories` were analyzed and their core features ported from Godot/GDScript/C++ to TypeScript/Three.js. Each plugin is:
1. **Ported** as a standalone TypeScript module in `src/plugins/`
2. **Imported** in `src/main.ts`
3. **Initialized** with specific game parameters
4. **Updated** each frame in the game loop (where applicable)

**Verification status (December 18, 2026):** runtime verification in a live browser confirmed the world rendering, GLB model loading and player collision, dialogue UI, debug overlay, cinematic playback, camera shake, terrain editing API, navmesh walkable sampling, ECS, and two-client multiplayer message sync (via a test relay). Measured performance after fixes: 146.8 FPS avg / 6.81 ms frame / 124 draw calls / 604k triangles / 133 MB heap at the tested viewport. Everything else claimed above ranges from simplified (PARTIAL) to non-functional placeholders; see [`docs/PLUGIN_VERIFICATION_REPORT.md`](./PLUGIN_VERIFICATION_REPORT.md) for per-plugin evidence, failed/blocked tests, and the list of fixes applied during verification. This project is **not** AAA-quality and makes no such claim: character models are static (no animation playback), several systems are demonstration-grade ports, and the dev-time tools (rigging, CSG, photogrammetry, asset pipeline, MCP) do not perform their advertised operations.