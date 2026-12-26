// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'web-build/*', '.expo/*', 'android/*', 'ios/*'],
  },
  {
    rules: {
      // Reanimated's shared values are written with `.value = …`. The rule takes that for changing React's own state.
      'react-hooks/immutability': 'off',
    },
  },
  {
    files: ['**/__tests__/**'],
    rules: {
      // jest.mock has to stand above the imports it replaces, and some tests load a fresh copy of a module
      'import/first': 'off',
      '@typescript-eslint/no-require-imports': 'off',
      // fast-check is meant to be used as `fc.integer()`
      'import/no-named-as-default-member': 'off',
    },
  },
]);
