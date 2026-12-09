import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
rmSync('dist', {recursive:true, force:true}); mkdirSync('dist');
cpSync('gallery.html','dist/index.html');
for (const name of ['washington','badaling','tiantan','tsinghua','westlake']) {
  execFileSync(process.execPath, [resolve('node_modules/vite/bin/vite.js'), 'build', resolve('models',name), '--base', `/${name}/`, '--outDir', resolve('dist',name)], {stdio:'inherit'});
}
