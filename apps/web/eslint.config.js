import baseConfig from '../../eslint.config.base.js';

const source = baseConfig[0];

export default [
  ...baseConfig,
  {
    files: ['e2e/**/*.ts', 'playwright.config.ts'],
    languageOptions: source?.languageOptions,
    plugins: source?.plugins,
    rules: source?.rules,
  },
];
