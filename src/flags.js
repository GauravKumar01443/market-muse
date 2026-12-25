/* Set by build.mjs. Both are off when the source runs without a build, as in the tests. */
export const AI = typeof BUILD_AI !== 'undefined' && BUILD_AI;
export const ACCOUNTS = typeof BUILD_ACCOUNTS !== 'undefined' && BUILD_ACCOUNTS;
