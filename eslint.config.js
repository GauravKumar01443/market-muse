import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['public/app.js', 'node_modules'] },
  js.configs.recommended,
  { rules: { 'one-var': ['error', 'never'], 'prefer-const': 'error', eqeqeq: ['error', 'smart'] } },
  { files: ['src/**/*.js'], languageOptions: { globals: globals.browser } },
  { files: ['tests/**'], languageOptions: { globals: globals.node } },
];
