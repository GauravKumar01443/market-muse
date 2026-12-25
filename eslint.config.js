import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['public/app.js', 'dist', 'node_modules'] },
  js.configs.recommended,
  { rules: { 'one-var': ['error', 'never'], 'prefer-const': 'error', eqeqeq: ['error', 'smart'] } },
  {
    files: ['src/**/*.js'],
    languageOptions: { globals: { ...globals.browser, BUILD_AI: false, BUILD_ACCOUNTS: false } },
  },
  { files: ['tests/**', 'build.mjs'], languageOptions: { globals: globals.node } },
];
