import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const vite = resolve('node_modules/vite/bin/vite.js');
const output = resolve('dist');
const sharedAudio = resolve('models/westlake/public/audio');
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
  'uummannaq',
  'gasadalur',
  'baoshan',
  'misfat',
];

function build(root, base, outDir) {
  execFileSync(process.execPath, [vite, 'build', resolve(root), '--base', base, '--outDir', outDir], {
    stdio: 'inherit',
  });
}

rmSync(output, { recursive: true, force: true });
build('home', '/', output);
for (const model of models) {
  const outDir = resolve(output, model);
  build(`models/${model}`, `/${model}/`, outDir);
  if (existsSync(sharedAudio)) {
    cpSync(sharedAudio, resolve(outDir, 'audio'), { recursive: true });
  }
}
