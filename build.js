import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';

const vite = resolve('node_modules/vite/bin/vite.js');
const output = resolve('dist');
const models = [
  'washington',
  'badaling',
  'tiantan',
  'tsinghua',
  'westlake',
  'santorini',
  'hallstatt',
  'reine',
  'ine',
  'xingping',
  'shirakawago',
];

function build(root, base, outDir) {
  execFileSync(process.execPath, [vite, 'build', resolve(root), '--base', base, '--outDir', outDir], {
    stdio: 'inherit',
  });
}

rmSync(output, { recursive: true, force: true });
build('home', '/', output);
for (const model of models) {
  build(`models/${model}`, `/${model}/`, resolve(output, model));
}
