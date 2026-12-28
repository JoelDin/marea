import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

/** Packages each workspace may import. Anything else under @marea is an error. */
const allowed = {
  'packages/shared': [],
  'packages/config': ['shared'],
  'packages/astro': ['shared'],
  'packages/tides': ['shared', 'config'],
  'packages/safety': ['shared', 'config'],
  'packages/scoring': ['shared', 'config', 'astro', 'tides', 'safety'],
  'packages/bathymetry': ['shared', 'config'],
  'apps/server': ['shared', 'config', 'tides', 'bathymetry'],
  // The services of the server, in the browser.
  'apps/edge': ['shared', 'config', 'tides', 'bathymetry'],
  'apps/web': ['shared', 'config', 'tides', 'astro', 'safety', 'scoring'],
};
const packages = ['shared', 'config', 'astro', 'tides', 'safety', 'scoring', 'bathymetry', 'server', 'web'];

const boundaries = Object.entries(allowed).map(([dir, ok]) => ({
  files: [`${dir}/**/*.{ts,tsx}`],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            group: packages.filter((p) => !ok.includes(p)).flatMap((p) => [`@marea/${p}`, `@marea/${p}/*`]),
            message: `Not an allowed dependency of ${dir}. See docs/ARCHITECTURE.md, section 1.`,
          },
        ],
      },
    ],
  },
}));

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      '.cache/**',
      'design/**',
      'docs/**',
      'fixtures/**',
      'data/**',
      '.*/**',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [...tseslint.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/method-signature-style': 'error',
      eqeqeq: 'error',
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },
  {
    files: ['**/*.test.{ts,tsx}'],
    rules: { '@typescript-eslint/no-floating-promises': 'off' },
  },
  { files: ['tools/**/*.ts', 'apps/server/**/*.ts'], rules: { 'no-console': 'off' } },
  { files: ['apps/web/**/*.{ts,tsx}'], ...reactHooks.configs.flat['recommended-latest'] },
  {
    files: ['apps/web/public/**/*.js'],
    languageOptions: { globals: { document: 'readonly', localStorage: 'readonly', matchMedia: 'readonly' } },
  },
  ...boundaries,
);
