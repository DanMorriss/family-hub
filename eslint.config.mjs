// Only what isn't checked elsewhere: how big a component can get. Formatting is Prettier's, and
// unused code is the compiler's and knip's.
import angular from 'angular-eslint';
import tseslint from 'typescript-eslint';
import { MAX_LINES } from './tools/limits.mjs';

// Lines of code: comments and blank lines don't count, as the reasons for things should stay
// written down. Templates count as well, so moving one out of its component doesn't get round it.
const maxLines = (max) => ['error', { max, skipBlankLines: true, skipComments: true }];

export default [
  { ignores: ['**/*.spec.ts'] },
  {
    files: ['src/app/**/*.ts'],
    languageOptions: { parser: tseslint.parser },
  },
  {
    files: ['src/app/**/*.html'],
    languageOptions: { parser: angular.templateParser },
  },
  {
    files: ['src/app/**/*.ts', 'src/app/**/*.html'],
    rules: { 'max-lines': maxLines(MAX_LINES) },
  },
];
