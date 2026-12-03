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

const vendorDir = path.join(publicDir, 'assets', 'vendor');
fs.mkdirSync(vendorDir, { recursive: true });
const vendorFiles = [
  ['node_modules/jsqr/dist/jsQR.js', 'jsqr.js'],
  ['node_modules/qrcode-generator/dist/qrcode.js', 'qrcode.js'],
];
for (const [srcRel, destName] of vendorFiles) {
  const srcPath = path.join(root, srcRel);
  if (fs.existsSync(srcPath)) {
    fs.copyFileSync(srcPath, path.join(vendorDir, destName));
  }
}

console.log('Prepared Cloudflare assets (public/) and verified migrations/ directory.');
