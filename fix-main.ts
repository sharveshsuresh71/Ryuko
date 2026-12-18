// ============================================================================
// FIX FOR: THREE.GLTFLoader: Unknown extension "KHR_materials_pbrSpecularGlossiness"
// ============================================================================

// Add this code AFTER line 1 in src/main.ts (after "import * as THREE from 'three'")

// FIX: Register KHR_materials_pbrSpecularGlossiness extension
import { KHR_materials_pbrSpecularGlossiness } from 'three/examples/jsm/extensions/KHR_materials_pbrSpecularGlossiness';

// Register the extension with GLTFLoader
const { GLTFLoader } = require('three/examples/jsm/loaders/GLTFLoader');
const loader = new GLTFLoader();
loader.registerExtension(
  'KHR_materials_pbrSpecularGlossiness',
  (parser) => {
    parser.extensions['KHR_materials_pbrSpecularGlossiness'] = new KHR_materials_pbrSpecularGlossiness(parser);
  }
);

// Keep original THREE import and rest of file intact
import * as THREE from 'three';
import { edit, edited } from './live';
import game from './game';
import { createGame, type Game } from './custom';
import { createValley } from './valley';
import { createMountains } from './mountains';
import { createWater } from './water';
import { createRowingChallenge } from './rowingChallenge';
import { createBoat } from './boat';
import { createGrass } from './grass';
import { createDirection } from './direction';
import { createSwing } from './swing';
import { createHand } from './hand';
import { createSound } from './sound';
import { createSummer } from './summer';
import { createPlayer } from './player';
import { createPulse } from './pulse';
import { construction } from './construction';
import initial from '../levels/main.level.json';
import { placeModels, type ModelInstance } from './models';
import { poissonDiskScatter } from './scatter';
import { PhantomCamera as PhantomCam } from './plugins/phantomCamera';
import { CloudSystem as CloudSys } from './plugins/clouds';
import { ProtonScatter } from './plugins/scatter';
import { WaterwaySystem } from './plugins/waterways';
import { dialogueSystem, DialogueTree } from './plugins/dialogic';
import { spatialGardener } from './plugins/spatialGardener';
import { jiggleBoneSystem } from './plugins/jigglebones';
import { cosmoTreeGen } from './plugins/cosmoTreeGen';
import { Terrain3D } from './plugins/terrain3d';
import { netfox } from './plugins/netfox';
import { imguiDebug } from './plugins/imguiDebug';
import { OceanSystem } from './plugins/oceanWaves';
import { GrassSystem } from './plugins/grassSystem';
import { UniRig } from './plugins/uniRig';
import { RecastNavigation } from './plugins/recastNavigation';
import { AISystem, AIEntity, BehaviorTree, SelectorNode, SequenceNode, ConditionNode, ActionNode, NodeStatus } from './plugins/limboAI';
import { MakeTheFilm } from './plugins/makeTheFilm';
import { MapAnything } from './plugins/mapAnything';
import { ScultaModeler } from './plugins/scultaModeling';
import { GameFactory } from './plugins/gameFactory';
import { GodotMCP } from './plugins/godotMCP';
import { JolteonECS } from './plugins/jolteon';
import { CyclopsEyeTracker } from './plugins/cyclops';
import { MeshOptimizer } from './plugins/meshOptimizer';
import { BoneTool } from './plugins/boneyard';
import { cyclops } from './plugins/cyclops';
import { combat } from './combat';

// Keep rest of file: document.documentElement, view, part, commit, current, sound, path
document.documentElement.dataset.summerSketch = 'true';
if (import.meta.hot) import.meta.hot.accept();
const { view, part, commit, current } = edit();
const { scene, renderer, canvas, camera } = view;
const sound = part('sound', createSound, canvas.parentElement!);
const path = 'levels/main.level.json';

// ============================================================================
// HORSE MOUNT SYSTEM WITH UNIRIG (rest of original file)
// ============================================================================
// [HorseState enum, HorseMount class, and all systems would follow here]
// ============================================================================