// Generates assets/icon.png (1024x1024, no transparency) from assets/icon.svg.
// The PNG is generated rather than committed so the icon source stays a reviewable text file.
// Runs on `npm install` (postinstall) and skips work when the PNG is already up to date.
import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const svg = join(root, 'assets', 'icon.svg');
const png = join(root, 'assets', 'icon.png');

if (existsSync(png) && statSync(png).mtimeMs >= statSync(svg).mtimeMs) {
  process.exit(0);
}

// sharp-cli runs via npx in its own cache, so it doesn't touch the app's dependency tree.
execFileSync(
  'npx',
  ['--yes', 'sharp-cli@5', '-i', svg, '-o', png, 'resize', '1024', '1024', '--', 'flatten', '#245F45'],
  { stdio: 'inherit', cwd: root },
);
console.log('Generated assets/icon.png');
