import baseConfig from '../../eslint.config.base.js';

export default [
  ...baseConfig,
  {
    // Narrow OpenAPI / Zod3 interop seams. Prefer deleting these when the
    // upstream types expose the needed surface without double assertion.
    files: [
      'src/public-api/v1/openapi-document.ts',
      'src/public-api/v1/zod3-json-schema-converter.ts',
    ],
    rules: {
      'no-restricted-syntax': 'off',
    },
  },
];
