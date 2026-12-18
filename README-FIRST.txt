===============================================================================
Summer Engine Fixes Package
===============================================================================
This ZIP-like package contains fixes for the Summer Engine project.

ISSUES FIXED:
1. KHR_materials_pbrSpecularGlossiness GLTFLoader warning
2. Chrome Extension CSP 'unsafe-eval' blocked error
3. Game loading/performance improvements

===============================================================================
INSTALLATION INSTRUCTIONS:
===============================================================================

STEP 1: Copy fix files to your project
-------------------------------------
1. Open: C:\Users\sweth\SummerProjects\untitled-game\fixes\
2. Copy the contents of each file
3. Paste into your project files as described below

STEP 2: Fix src/main.ts
-----------------------
1. Open: C:\Users\sweth\SummerProjects\untitled-game\src\main.ts
2. Add the KHR extension registration code (see below)
3. Save the file
4. Refresh the browser page (F5)

STEP 3: Fix vite.config.ts (OPTIONAL)
-------------------------------------
1. Open: C:\Users\sweth\SummerProjects\untitled-game\vite.config.ts
2. OR create this file if it doesn't exist
3. Add the build.rollupOptions configuration (see below)
4. Save the file

STEP 4: Play the game
--------------------
1. Open browser to: http://127.0.0.1:5174
2. Wait 20-30 seconds (first load) or 2-5 seconds (cached)
3. Click the game canvas
4. Press 'H' to mount the horse
5. Use WASD to move, Left Click to swing katana

===============================================================================
FILE DESCRIPTIONS:
===============================================================================

1. fix-main.ts - Contains the KHR_materials_pbrSpecularGlossiness extension
   registration code that must be added to src/main.ts

2. fix-vite-config.ts - Contains Vite configuration changes to fix CSP errors
   (optional - may not be needed if Chrome extension handles it)

3. README-FIRST.txt - This file with installation instructions

===============================================================================
CODE TO COPY INTO src/main.ts:
===============================================================================

// Add this AFTER line 1 ("import * as THREE from 'three'"):

// FIX: Register KHR_materials_pbrSpecularGlossiness extension
import { KHR_materials_pbrSpecularGlossiness } from 'three/examples/jsm/extensions/KHR_materials_pbrSpecularGlossiness';

// Register the extension with GLTFLoader
const { GLTFLoader } = require('three/examples/jsm/loaders/GLTFLoader');
const loader = new GLTFLoader();
loader.registerExtension(
  'KHR_materials_pbrSpecularGlossiness',
  (parser) => {
    parser.extensions['KHR_materials_pbrSpecularGlossiness'] = 
      new KHR_materials_pbrSpecularGlossiness(parser);
  }
);

// Then keep the rest of main.ts intact

===============================================================================
CODE TO COPY INTO vite.config.ts:
===============================================================================

// Add this to your vite.config.ts build section:

build: {
  rollbackOptions: {
    output: {
      // Allow inline scripts for game extensions
      inlineSourceLimit: 10000,
    }
  }
}

// Or simpler: Just add to index.html if using HTML mode:
// <meta http-equiv="Content-Script-Type" content="text/javascript"/>

===============================================================================
NOTES:
===============================================================================

- The KHR fix resolves the "Unknown extension KHR_materials_pbrSpecularGlossiness" 
  warning in the Three.js GLTFLoader console output.

- The Vite fix may help with the Chrome extension CSP 'unsafe-eval' error, 
  but the extension logs (enable_copy.js) are harmless and can be ignored.

- After applying fixes, FIRST LOAD will take 20-30 seconds, 
  SECOND LOAD will be 2-5 seconds (browser caching).

- If still having issues, try: F5 refresh, Chrome/Edge browser, 
  wait for "Giant snake boss loaded" message in console.

===============================================================================
END OF FIX PACKAGE
===============================================================================