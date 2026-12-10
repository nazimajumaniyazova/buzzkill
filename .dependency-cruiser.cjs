/**
 * Architecture rules between workspace packages. Package manifests already stop undeclared
 * imports (pnpm); these rules stop declared-but-forbidden directions and structural smells.
 * Run: pnpm exec depcruise apps packages
 *
 * @type {import('dependency-cruiser').IConfiguration}
 */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment:
        'Circular dependencies make modules impossible to reason about or test alone. ' +
        'Cycles made only of type imports do not exist at runtime and are allowed.',
      from: {},
      to: { circular: true, viaOnly: { dependencyTypesNot: ['type-only'] } },
    },
    {
      name: 'not-to-unresolvable',
      severity: 'error',
      comment:
        'An import that cannot be resolved is a typo or a missing dependency. The virtual ' +
        'module of a Vite plugin has no file: TypeScript checks its declared types.',
      from: {},
      to: { couldNotResolve: true, pathNot: '^virtual:' },
    },
    {
      name: 'engine-is-standalone',
      severity: 'error',
      comment: 'The engine knows nothing about the game, the design system, the app or React.',
      from: { path: '^packages/engine/' },
      to: { path: '^(packages/(game|ui)|apps)/|node_modules/react(-dom)?/' },
    },
    {
      name: 'engine-core-is-headless',
      severity: 'error',
      comment:
        'The main engine entry compiles without the DOM lib so the game and the server can use ' +
        'it; only src/browser may touch the DOM, and nothing outside it imports it.',
      from: { path: '^packages/engine/src/(?!browser/)' },
      to: { path: '^packages/engine/src/browser/' },
    },
    {
      name: 'game-depends-only-on-engine',
      severity: 'error',
      comment: 'The game domain depends on the engine only; it never imports UI, the app or React.',
      from: { path: '^packages/game/' },
      to: { path: '^(packages/ui|apps)/|node_modules/react(-dom)?/' },
    },
    {
      name: 'server-depends-only-on-game',
      severity: 'error',
      comment:
        'The backend logic plays replays with the game and its engine; it never imports UI, art, ' +
        'the app or React (ADR-0007).',
      from: { path: '^packages/server/' },
      to: { path: '^(packages/(ui|art)|apps)/|node_modules/react(-dom)?/' },
    },
    {
      name: 'nothing-imports-the-server',
      severity: 'error',
      comment: 'The backend logic runs only in the Edge Function; the browser never ships it.',
      from: { path: '^(apps|packages/(engine|game|ui|art))/' },
      to: { path: '^packages/server/' },
    },
    {
      name: 'ui-knows-nothing-about-game',
      severity: 'error',
      comment: 'The design system is reusable: no imports from engine, game or the app.',
      from: { path: '^packages/ui/' },
      to: { path: '^(packages/(engine|game)|apps)/' },
    },
    {
      name: 'no-deep-imports',
      severity: 'error',
      comment: 'Other packages are used only through their public entry (src/index.ts).',
      from: { path: '^(apps|packages)/([^/]+)/' },
      // The declared subpath exports: the engine's browser entry and the tokens stylesheet.
      to: {
        path: '^packages/(?!$2/)[^/]+/src/(?!index\\.ts$)(?!browser/index\\.ts$)(?!tokens/tokens\\.css$)',
      },
    },
    {
      name: 'art-is-standalone',
      severity: 'error',
      comment:
        'The art is drawn from numbers and strings alone (ADR-0015): it imports nothing in the ' +
        'repository. Its tests read the game configuration to check the frame sizes.',
      from: { path: '^packages/art/src/', pathNot: '\\.test\\.ts$' },
      to: { path: '^(packages/(engine|game|ui)|apps)/' },
    },
    {
      name: 'web-loads-art-as-files',
      severity: 'error',
      comment:
        'The game loads the art as the atlases the asset pipeline generates (ADR-0016), never as ' +
        'code: importing @buzzkill/art would put its SVG generators in the bundle. Only the ' +
        'pipeline in apps/web/scripts imports it.',
      from: { path: '^apps/web/src/' },
      to: { path: '^packages/art/' },
    },
    {
      name: 'game-chunk-loads-on-demand',
      severity: 'error',
      comment:
        'The code of a run is a chunk of its own that downloads after the menu (#112). The shell ' +
        'reaches it only through the dynamic import in src/game/import-chunk.ts; a static import ' +
        'of one of its modules from outside would pull it into the main chunk. Types are free.',
      from: {
        path: '^apps/web/src/',
        pathNot: [
          '^apps/web/src/(GameView|GameHud|ReplayView)\\.tsx$',
          '^apps/web/src/game/(game-chunk|load-assets|assets|sprites|draw-game)\\.ts$',
          '^apps/web/src/assets/manifest\\.gen\\.ts$',
          '\\.test\\.tsx?$',
        ],
      },
      to: {
        path: [
          '^apps/web/src/(GameView|GameHud|ReplayView)\\.tsx$',
          '^apps/web/src/game/(game-chunk|load-assets|assets|sprites|draw-game)\\.ts$',
          '^apps/web/src/assets/manifest\\.gen\\.ts$',
        ],
        dependencyTypesNot: ['type-only', 'dynamic-import'],
      },
    },
    {
      name: 'supabase-loads-on-demand',
      severity: 'error',
      comment:
        'The backend never holds up the menu or a run (#222): supabase-js downloads only when ' +
        'something asks for the client, through the dynamic import in src/backend/client.ts. A ' +
        'static import would pull it into the main chunk. Types are free.',
      from: { path: '^apps/web/src/', pathNot: '\\.test\\.tsx?$' },
      to: {
        path: 'node_modules/.*@supabase/',
        dependencyTypesNot: ['type-only', 'dynamic-import'],
      },
    },
    {
      name: 'boards-load-on-demand',
      severity: 'error',
      comment:
        'The boards are a chunk of their own that downloads when the player opens them (#220). ' +
        'The shell reaches src/boards only through a dynamic import; a static one would pull ' +
        'the screen and TanStack Query into the main chunk. Types are free.',
      from: { path: '^apps/web/src/', pathNot: ['^apps/web/src/boards/', '\\.test\\.tsx?$'] },
      to: { path: '^apps/web/src/boards/', dependencyTypesNot: ['type-only', 'dynamic-import'] },
    },
    {
      name: 'tanstack-loads-with-the-boards',
      severity: 'error',
      comment:
        'TanStack Query holds the server state of the boards (#220) and downloads with them: only ' +
        'src/boards imports it.',
      from: { path: '^apps/web/src/', pathNot: ['^apps/web/src/boards/', '\\.test\\.tsx?$'] },
      to: { path: 'node_modules/.*@tanstack/', dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'not-to-test',
      severity: 'error',
      comment: 'Production code must not import tests, stories or test utilities.',
      from: { pathNot: '\\.(test|spec|bench)\\.[jt]sx?$|\\.stories\\.tsx?$|test-utils' },
      to: { path: '\\.(test|spec|bench)\\.[jt]sx?$|\\.stories\\.tsx?$|test-utils' },
    },
    {
      name: 'no-orphans',
      severity: 'error',
      comment:
        'A module nobody imports and that imports nothing is dead code or a forgotten entry.',
      from: {
        orphan: true,
        pathNot: [
          '\\.d\\.ts$',
          '(^|/)\\.[^/]+\\.(js|cjs|mjs|ts|json)$',
          '\\.config\\.[jt]s$',
          '/src/index\\.ts$',
          // Tests, benchmarks and their setup files are entry points: nothing imports them by design.
          '\\.(test|bench)\\.[jt]sx?$',
          '/__tests__/',
          // Storybook reads its configuration folder itself.
          '/[.]storybook/',
        ],
      },
      to: {},
    },
  ],
  options: {
    doNotFollow: { path: ['node_modules'] },
    exclude: {
      path: ['(^|/)(dist|coverage|storybook-static|\\.turbo)/'],
    },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['module', 'main', 'types', 'typings'],
      extensions: ['.ts', '.tsx', '.js', '.jsx', '.json', '.css'],
    },
    reporterOptions: {
      text: { highlightFocused: true },
    },
  },
};
