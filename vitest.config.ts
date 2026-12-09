import { defineConfig } from 'vitest/config';

const headlessThresholds = { lines: 80, functions: 80, branches: 80, statements: 80 };

export default defineConfig({
  test: {
    // Every package and app is a Vitest project with its own environment; see
    // packages/config/vitest for the presets.
    projects: ['packages/*', 'apps/*'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov', 'json-summary', 'json'],
      // Source files only: a JSON file under src (such as a tsconfig with comments) is not code.
      include: ['packages/*/src/**/*.{ts,tsx}', 'apps/*/src/**/*.{ts,tsx}'],
      exclude: [
        '**/*.stories.tsx',
        '**/*.gen.ts',
        '**/index.ts',
        '**/*.test.{ts,tsx}',
        '**/*.bench.ts',
        '**/*.d.ts',
        // React bootstrap: finds #root and renders. It runs only in a browser and holds no logic.
        'apps/web/src/main.tsx',
      ],
      // The engine, the simulation and the server are pure logic and must stay well covered.
      // The design system, the art and the shell hold their thresholds at the coverage they had
      // when these were set (#330), rounded down, so that coverage does not slip unnoticed. Their
      // branches sit lower: some run only in a real browser, in the Storybook tests and the
      // end-to-end specs, which this report does not count. Scripts, stories and generated files
      // are not the product's code, so they are left out above.
      thresholds: {
        'packages/engine/src/**': headlessThresholds,
        'packages/game/src/**': headlessThresholds,
        'packages/server/src/**': headlessThresholds,
        'packages/ui/src/**': { lines: 96, functions: 98, branches: 89, statements: 96 },
        'packages/art/src/**': { lines: 100, functions: 100, branches: 90, statements: 100 },
        'apps/web/src/**': { lines: 96, functions: 93, branches: 94, statements: 96 },
      },
    },
  },
});
