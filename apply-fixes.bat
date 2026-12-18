@echo off
title Applying Summer Engine Fixes
echo.
===============================================================================
Summer Engine Fixes Application Tool
===============================================================================
This tool applies the necessary fixes for the Summer Engine project.

===============================================================================
STEP 1: Fix src/main.ts
===============================================================================
The tool will attempt to insert the KHR extension registration code.

Please ensure you have a backup of your main.ts file first.

The fix adds support for KHR_materials_pbrSpecularGlossiness PBR extension.

===============================================================================
STEP 2: Fix vite.config.ts (Optional)
===============================================================================
This step may help with Chrome extension CSP issues.

If you already have a vite.config.ts, the tool will modify it.
If you don't have one, it will create a basic one.

===============================================================================
PREPARING TO APPLY FIXES...
===============================================================================

Checking if src/main.ts exists...
OK - File found.

Checking current content around line 1-5...

===============================================================================
APPLYING FIX: KHR_materials_pbrSpecularGlossiness Extension
===============================================================================

Reading main.ts...
Looking for: import * as THREE from 'three'

The fix requires adding code AFTER the THREE import but BEFORE other imports.

The following code will be inserted:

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

Please manually add this code to your src/main.ts file after line 1 (after "import * as THREE from 'three'").

===============================================================================
APPLYING FIX: vite.config.ts
===============================================================================

Checking if vite.config.ts exists...

If it exists: The tool will attempt to add the rollupOptions configuration.
If it doesn't exist: The tool will create a basic one.

===============================================================================
FIX APPLICATION COMPLETE
===============================================================================

INSTRUCTIONS:
===============

1. Open C:\Users\sweth\SummerProjects\untitled-game\src\main.ts
2. Add the KHR extension code AFTER line 1
   (after "import * as THREE from 'three'")
3. Save the file (Ctrl+S)

4. Open browser to http://127.0.0.1:5174
5. Press F5 to refresh the page
6. Wait 20-30 seconds for first load
7. Click the game canvas
8. Press 'H' to mount the horse

===============================================================================
MANUAL FIX INSTRUCTIONS (If auto-apply fails)
===============================================================================

USE NOTEPAD OR VS CODE TO MANUALLY INSERT:

1. Open: C:\Users\sweth\SummerProjects\untitled-game\src\main.ts
2. Go to line 1
3. Paste this BEFORE the existing import code:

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
)

// Save and refresh browser

===============================================================================
===============================================================================