import { cp, mkdir, rm, readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
const root = new URL('../', import.meta.url);
const output = new URL('../dist/', import.meta.url);
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const file of ['index.html', 'styles.css', 'favicon.svg', 'manifest.webmanifest', 'icons', 'src']) {
  await cp(new URL(file, root), new URL(file, output), { recursive: true });
}

// Public provenance lets the deployment check distinguish a new release from cached content.
let commit = process.env.GITHUB_SHA || null;
if (!commit) {
  try { commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
  catch { /* Downloaded source archives may not contain Git metadata. */ }
}
const assets = {};
async function fingerprint(directory, prefix = '') {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = prefix + entry.name;
    if (entry.isDirectory()) await fingerprint(new URL(entry.name + '/', directory), path + '/');
    else if (entry.isFile()) assets[path] = createHash('sha256').update(await readFile(new URL(entry.name, directory))).digest('hex');
  }
}
await fingerprint(output);
const template = await readFile(new URL('sw.js',root),'utf8');
const release = createHash('sha256').update(JSON.stringify(assets)).update(template).digest('hex');
const precache = Object.entries(assets).map(([path,hash]) => [path,'sha256-' + Buffer.from(hash,'hex').toString('base64')]);
const worker = template.replace('const release = "";',`const release = ${JSON.stringify(release)};`).replace('const assets = [];',`const assets = ${JSON.stringify(precache)};`);
await writeFile(new URL('sw.js',output),worker);
assets['sw.js'] = createHash('sha256').update(worker).digest('hex');
await writeFile(new URL('deployment.json', output), JSON.stringify({ project: '100ms-scientific-calculator', commit, assets }, null, 2) + '\n');
await writeFile(new URL('.nojekyll', output), '');
console.log('Static website built in dist/');
