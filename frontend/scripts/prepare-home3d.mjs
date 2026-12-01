// Resolve the pinned upstream engine locally, including GitHub ZIP checkouts without submodules.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const revision = '392bb92cbb5cf13a673795193aadb5e9c62b5bfe';
const engines = {
  'constraintEngine.js': '523cbb49ffa955f6de4d2936b073ed2247575a6687c871416879ce015efaf43e',
  'collisionEngine.js': '1c7c8f128d096663dd76aae8dd76dc8a7c629d50adc171d60417c2c9ee2b3dbc',
};
const cache = path.join(root, '.home3d');
await mkdir(cache, { recursive: true });
for (const [name, digest] of Object.entries(engines)) {
  const verify = data => createHash('sha256').update(data).digest('hex') === digest;
  const destination = path.join(cache, name);
  const upstream = path.join(root, '../third_party/Home3D/frontend/src/engine', name);
  let data;
  for (const candidate of [destination, upstream]) {
    const local = await readFile(candidate, 'utf8').catch(() => '');
    const normalized = local.replaceAll('\r\n', '\n');
    if (verify(normalized)) { data = normalized; break; }
  }
  if (!data) {
    const url = 'https://raw.githubusercontent.com/lohith9/Home_View/' + revision + '/frontend/src/engine/' + name;
    const result = await fetch(url, {signal: AbortSignal.timeout(25000)});
    if (!result.ok) throw new Error('Home3D download failed. Run git submodule update --init and retry.');
    data = (await result.text()).replaceAll('\r\n', '\n');
    if (!verify(data)) throw new Error('Home3D integrity mismatch for ' + name);
  }
  const temporary = destination + '.' + process.pid;
  await writeFile(temporary, data);
  await rename(temporary, destination);
}
console.log('Home3D engine ready at ' + revision.slice(0, 12));
