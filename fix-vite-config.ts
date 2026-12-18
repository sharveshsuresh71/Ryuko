// ============================================================================
// FIX FOR: Content Security Policy 'unsafe-eval' blocked
// ============================================================================

// Add this to vite.config.ts in your project root

import { defineConfig } from 'vite'

export default defineConfig({
  mode: 'sketch',
  base: '/',
  root: 'src',
  publicDir: '../public',
  // ... your existing config ...
  
  // FIX: Allow inline scripts for game extensions
  build: {
    rollupOptions: {
      output: {
        // Allow inline scripts for E.C.P. and game functionality
        inlineSourceLimit: 10000,
        // Don't minify inline evals that the extension needs
        // (may need further config depending on specific errors)
      }
    }
  },
  
  // Alternative: Add CSP meta tag in index.html if using HTML mode
  // server: {
  //   open: true,
  //   host: '127.0.0.1',
  //   port: 5174
  // }
  
  // Or add to index.html head if using HTML mode:
  // <meta http-equiv="Content-Script-Type" content="text/javascript"/>
  // <meta http-equiv="Content-Type" content="text/html; charset=UTF-8"/>
}),