import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const publicDir = path.join(root, 'public');
const migrationsDir = path.join(root, 'migrations');

fs.mkdirSync(publicDir, { recursive: true });
fs.mkdirSync(migrationsDir, { recursive: true });

for (const file of ['index.html', 'admin.html']) {
  const src = path.join(root, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(publicDir, file));
  }
}

for (const file of fs.readdirSync(root).filter((f) => /^[0-9]{4}_.*\.sql$/.test(f)).sort()) {
  fs.copyFileSync(path.join(root, file), path.join(migrationsDir, file));
}

console.log('Prepared Cloudflare assets (public/) and verified migrations/ directory.');
