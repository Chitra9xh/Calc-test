import { cp, mkdir, rm } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
const output = new URL('../dist/', import.meta.url);
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const file of ['index.html', 'styles.css', 'favicon.svg', 'src']) {
  await cp(new URL(file, root), new URL(file, output), { recursive: true });
}
console.log('Static website built in dist/');
