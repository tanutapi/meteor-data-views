import { defineConfig } from 'tsup';

export default defineConfig({
  entry: { index: 'src/index.ts', client: 'src/client/index.ts', server: 'src/server/index.ts' },
  format: ['esm'],
  dts: true,
  clean: true,
  sourcemap: true,
  target: 'es2022',
  // Meteor packages (meteor/*) are provided by the host app at runtime.
  external: [/^meteor\//, 'react', 'react-dom'],
});
