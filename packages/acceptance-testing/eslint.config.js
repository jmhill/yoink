import baseConfig from '../../eslint.config.base.js';

export default [
  ...baseConfig,
  {
    // HTTP actor is a CoreActor subset; BrowserActor adds UI-only methods.
    // The harness returns an HTTP actor where tests assert UnsupportedOperationError.
    files: ['src/harness.ts'],
    rules: {
      'no-restricted-syntax': 'off',
    },
  },
];
