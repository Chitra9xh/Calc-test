/** Ponytail: one Activity + bundled assets; use the Android Gradle plugin if native modules/dependencies grow. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const debug = process.argv.includes('--debug');
const output = resolve(root, 'test-results/android', debug ? 'debug' : 'release');
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
assert.ok(sdk, 'Set ANDROID_HOME to the Android SDK directory.');
const tools = resolve(sdk, 'build-tools/36.0.0');
const platform = resolve(sdk, 'platforms/android-36/android.jar');
const run = (file, args, cwd = root) => execFileSync(file, args, { cwd, stdio: 'inherit' });
const dist = resolve(root, 'dist');
const provenance = JSON.parse(await readFile(resolve(dist, 'deployment.json'), 'utf8'));
assert.equal(provenance.project, '100ms-scientific-calculator');
for (const required of ['index.html', 'src/app.js', 'src/hardware.js', 'icons/icon-192.png']) assert.ok(provenance.assets[required], 'Run npm run build with all app assets first: ' + required);
await rm(output, { recursive: true, force: true });
for (const directory of ['classes', 'dex', 'res/drawable']) await mkdir(resolve(output, directory), { recursive: true });
await cp(resolve(dist, 'icons/icon-192.png'), resolve(output, 'res/drawable/icon.png'));
const manifest = (await readFile(resolve(root, 'android/AndroidManifest.xml'), 'utf8')).replace('android:debuggable="false"', 'android:debuggable="' + debug + '"');
assert.ok(!manifest.includes('android.permission.INTERNET'));
await writeFile(resolve(output, 'AndroidManifest.xml'), manifest);
run(resolve(tools, 'aapt2'), ['compile', '--dir', resolve(output, 'res'), '-o', resolve(output, 'resources.zip')]);
run(resolve(tools, 'aapt2'), ['link', '-o', resolve(output, 'resources.apk'), '--manifest', resolve(output, 'AndroidManifest.xml'), '-I', platform, '-A', dist, resolve(output, 'resources.zip')]);
run('javac', ['-source', '8', '-target', '8', '-classpath', platform, '-d', resolve(output, 'classes'), resolve(root, 'android/MainActivity.java')]);
const classes = (await readdir(resolve(output, 'classes/io/github/chitra9xh/calc100ms'))).filter(name => name.endsWith('.class')).map(name => resolve(output, 'classes/io/github/chitra9xh/calc100ms', name));
run(resolve(tools, 'd8'), ['--release', '--min-api', '26', '--lib', platform, '--output', resolve(output, 'dex'), ...classes]);
run('zip', ['-q', '-j', resolve(output, 'resources.apk'), resolve(output, 'dex/classes.dex')]);
const apk = resolve(output, debug ? '100MS-debug.apk' : '100MS-unsigned.apk');
run(resolve(tools, 'zipalign'), ['-f', '4', resolve(output, 'resources.apk'), apk]);
run(resolve(tools, 'zipalign'), ['-c', '4', apk]);
if (debug) {
  // This disposable key signs only the CI test variant. It is never a release identity or uploaded.
  const key = resolve(output, 'test-only.jks');
  run('keytool', ['-genkeypair', '-keystore', key, '-alias', 'test', '-storepass', 'android', '-keypass', 'android', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '2', '-dname', 'CN=100MS CI test only', '-noprompt']);
  run(resolve(tools, 'apksigner'), ['sign', '--ks', key, '--ks-pass', 'pass:android', '--key-pass', 'pass:android', apk]);
  run(resolve(tools, 'apksigner'), ['verify', '--verbose', apk]);
  await rm(key);
} else await cp(resolve(tools, 'lib/apksigner.jar'), resolve(output, 'apksigner.jar'));
const badging = execFileSync(resolve(tools, 'aapt2'), ['dump', 'badging', apk], { encoding: 'utf8' });
assert.match(badging, /package: name='io\.github\.chitra9xh\.calc100ms'/);
assert.equal(badging.includes('application-debuggable'), debug);
assert.doesNotMatch(badging, /uses-permission:/);
for (const [path, expected] of Object.entries(provenance.assets)) {
  const bytes = execFileSync('unzip', ['-p', apk, 'assets/' + path]);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), expected, 'Bundled asset differs: ' + path);
}
console.log('Built ' + apk + ' from web commit ' + provenance.commit);
