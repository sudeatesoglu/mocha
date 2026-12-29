// Reads the fuses out of a built Mocha app and fails unless they are what electron-builder.yml
// sets and the file protocol fuse is Disabled. Run on Node 24: node scripts/check-fuses/index.ts <app>
// It only reads the binary. Development and CI only; it never ships. The fuses library is found
// through electron-builder, which already brings it, so no dependency is added. Keep logic in
// fuses.ts, which is unit-tested.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { parse } from 'yaml';
import { checkFuses } from './fuses.ts';

const app = process.argv[2];
if (process.argv.length !== 3 || app === undefined || !app.endsWith('.app')) {
  process.stderr.write('usage: node scripts/check-fuses/index.ts <path to the built .app>\n');
  process.exit(1);
}
const viaBuilder = createRequire(createRequire(import.meta.url).resolve('electron-builder'));
const fuses = createRequire(viaBuilder.resolve('app-builder-lib'))('@electron/fuses') as {
  getCurrentFuseWire(app: string): Promise<Record<string, unknown>>;
  FuseV1Options: Record<string, string | number>;
};
const config = parse(readFileSync(join(import.meta.dirname, '../../electron-builder.yml'), 'utf8'));
for (const line of checkFuses(
  await fuses.getCurrentFuseWire(app),
  config?.electronFuses,
  fuses.FuseV1Options,
)) {
  process.stdout.write(`${line}\n`);
}
