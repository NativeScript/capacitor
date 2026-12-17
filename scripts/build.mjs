// Builds dist/ (the web side) and bridge/ (the NativeScript side) from src/ and src_bridge/.
import { rmSync } from 'node:fs';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
for (const dir of ['dist', 'bridge']) rmSync(`${root}${dir}`, { recursive: true, force: true });

const common = { absWorkingDir: root, bundle: true, logLevel: 'info' };

await build({ ...common, entryPoints: ['src/index.mts'], format: 'esm', external: ['@capacitor/core'], outfile: 'dist/esm/index.js' });
await build({
  ...common,
  entryPoints: ['src_bridge/index.ts'],
  format: 'cjs',
  platform: 'node',
  target: 'es2020',
  // `native.*` calls from the web view are evaluated in this module's scope.
  logOverride: { 'direct-eval': 'silent' },
  outfile: 'bridge/index.js',
});
