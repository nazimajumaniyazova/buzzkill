import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

import { assetBudget, inlineAsset } from './scripts/asset-budget';
import { contentSecurityPolicyPlugin } from './scripts/content-security-policy';
import { buildConstants } from './scripts/game-version';
import { refuseSecretsPlugin } from './scripts/secrets';

export default defineConfig({
  // The build reports the weight of the game's images and sounds and fails above their budget (#135),
  // writes the page's content security policy (ADR-0019, amendment of 2026-11-25), and refuses a
  // secret key in a variable it would ship (#316).
  plugins: [react(), assetBudget(), contentSecurityPolicyPlugin(), refuseSecretsPlugin()],
  define: buildConstants(),
  // The game's files stay files, which its loader fetches (#281).
  build: { assetsInlineLimit: inlineAsset },
});
