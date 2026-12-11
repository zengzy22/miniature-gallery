import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import path from 'node:path';

const root = path.resolve('dist');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.m4a': 'audio/mp4',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};
const compressible = new Set(['.html', '.js', '.css', '.json', '.svg', '.webmanifest']);
const gzCache = new Map();

http
  .createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      let file = path.resolve(root, '.' + pathname);
      if (file !== root && !file.startsWith(root + path.sep)) throw Error();
      const info = await stat(file);
      if (info.isDirectory()) {
        if (!pathname.endsWith('/')) {
          res.writeHead(308, { Location: pathname + '/' });
          return res.end();
        }
        file = path.join(file, 'index.html');
      }
      const ext = path.extname(file);
      const mime = types[ext] || 'application/octet-stream';
      const isHashed = pathname.includes('/assets/');
      const cacheControl = isHashed
        ? 'public, max-age=31536000, immutable'
        : ext === '.json' || ext === '.webp' || ext === '.m4a'
          ? 'public, max-age=3600'
          : 'no-cache';

      const ae = req.headers['accept-encoding'] || '';
      const useGzip = compressible.has(ext) && ae.includes('gzip');
      if (useGzip) {
        const key = `${file}:${info.mtimeMs}`;
        let gz = gzCache.get(key);
        if (!gz) {
          const raw = await readFile(file);
          gz = gzipSync(raw, { level: 6 });
          if (gzCache.size > 160) gzCache.clear();
          gzCache.set(key, gz);
        }
        res.writeHead(200, {
          'Content-Type': mime,
          'Content-Encoding': 'gzip',
          'Cache-Control': cacheControl,
          Vary: 'Accept-Encoding',
        });
        return res.end(gz);
      }

      const data = await readFile(file);
      res.writeHead(200, {
        'Content-Type': mime,
        'Cache-Control': cacheControl,
      });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
  })
  .listen(process.env.PORT || 3000, '0.0.0.0');
