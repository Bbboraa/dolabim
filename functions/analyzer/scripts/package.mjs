import { execSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const output = join(root, 'dist');
const architecture = process.env.LAMBDA_ARCH || 'arm64';

rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });
cpSync(join(root, 'src'), join(output, 'src'), { recursive: true });
cpSync(join(root, 'package.json'), join(output, 'package.json'));
cpSync(join(root, 'package-lock.json'), join(output, 'package-lock.json'));

execSync(`npm ci --omit=dev --os=linux --cpu=${architecture} --libc=glibc --no-audit --no-fund`, {
  cwd: output,
  stdio: 'inherit',
});

const sharpBinaries = join(output, 'node_modules', '@img');
for (const unused of ['sharp-wasm32', `sharp-linuxmusl-${architecture}`, `sharp-libvips-linuxmusl-${architecture}`]) {
  rmSync(join(sharpBinaries, unused), { recursive: true, force: true });
}
const installed = existsSync(sharpBinaries) ? readdirSync(sharpBinaries) : [];
const expected = `sharp-linux-${architecture}`;
if (!installed.includes(expected)) {
  throw new Error(`Missing ${expected} in the Lambda package (found: ${installed.join(', ') || 'nothing'})`);
}
console.log(`Lambda package ready in ${output} with ${installed.join(', ')}`);
