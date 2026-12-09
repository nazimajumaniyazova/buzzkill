import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

import { assetBudget, inlineAsset } from './scripts/asset-budget';
import { contentSecurityPolicyPlugin } from './scripts/content-security-policy';
import { buildConstants } from './scripts/game-version';
import { OFFLINE } from './scripts/offline';
import { refuseSecretsPlugin } from './scripts/secrets';
import { sourceMapPlugins } from './scripts/source-maps';

export default defineConfig({
  // The build reports the weight of the game's images and sounds and fails above their budget (#135),
  // writes the page's content security policy (ADR-0019, amendment of 2026-11-25), refuses a
  // secret key in a variable it would ship (#316), and writes the service worker that keeps the
  // game playable offline (ADR-0022). Vercel's production build also uploads its source maps to
  // Sentry, and ships none (ADR-0021).
  plugins: [
    react(),
    assetBudget(),
    contentSecurityPolicyPlugin(),
    refuseSecretsPlugin(),
    VitePWA(OFFLINE),
    ...sourceMapPlugins(process.env),
  ],
  define: buildConstants(),
  // The game's files stay files, which its loader fetches (#281).
  build: { assetsInlineLimit: inlineAsset },
});
