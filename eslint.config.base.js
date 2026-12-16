import js from '@eslint/js';
import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';
import reactHooks from 'eslint-plugin-react-hooks';

const baseRules = {
  ...js.configs.recommended.rules,
  ...tsPlugin.configs.recommended.rules,
  'no-redeclare': 'off',
  'no-undef': 'off',
  '@typescript-eslint/no-unused-vars': [
    'error',
    {
      argsIgnorePattern: '^_',
      varsIgnorePattern: '^_',
      caughtErrorsIgnorePattern: '^_',
    },
  ],
  '@typescript-eslint/no-explicit-any': 'error',
  // Double assertion erases type safety. Prefer a narrow helper, Zod parse, or
  // a single justified assertion. Tests may still use it (see override below).
  'no-restricted-syntax': [
    'error',
    {
      selector:
        'TSAsExpression[expression.type="TSAsExpression"][expression.typeAnnotation.type="TSUnknownKeyword"]',
      message:
        'Do not use `as unknown as`. Prefer a typed helper, Zod parse, or fix the types. Tests may use it; production needs an allowlisted override with a reason.',
    },
  ],
};

export default [
  {
    files: ['src/**/*.{ts,tsx,js,jsx}'],
    ignores: [
      '**/dist/**',
      '**/.turbo/**',
      '**/node_modules/**',
      '**/coverage/**',
      '**/test-results/**',
    ],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
      },
    },
    plugins: {
      '@typescript-eslint': tsPlugin,
    },
    rules: baseRules,
  },
  {
    // Test doubles and fixture casting stay out of the production ban.
    files: [
      'src/**/*.{test,spec}.{ts,tsx}',
      'src/**/*.property.test.ts',
      'src/**/*.model.test.ts',
    ],
    rules: {
      'no-restricted-syntax': 'off',
    },
  },
  {
    files: ['src/**/*.{tsx,jsx}'],
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-hooks/exhaustive-deps': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
    },
  },
];
