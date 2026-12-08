// react-router's "module" build reads `import.meta`, which Meteor's bundler
// doesn't support yet, so load its CommonJS build (the package's "main").
// Types come from tsconfig "paths".
export * from 'react-router/dist/development/index.js';
