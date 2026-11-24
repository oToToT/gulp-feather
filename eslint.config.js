'use strict';

const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  { ignores: ['coverage/'] },
  js.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'commonjs',
      globals: globals.node,
    },
    rules: {
      'linebreak-style': ['error', 'unix'],
      'no-var': 'error',
      'prefer-const': 'error',
      'no-param-reassign': ['error', {
        props: true,
        ignorePropertyModificationsForRegex: ['^file$'],
      }],
    },
  },
];
