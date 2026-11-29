// 5D.2: put a prop (tools/car-import/barricade.py's .glb and .json) into a car pack.
//   node tools/car-import/pack-prop.mjs out/roadblock.glb <id> "<credit>" [--out play/cars] [--tex 512]
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const args = process.argv.slice(2);
const [glb, id, credit] = args;
const out = args.includes('--out') ? args[args.indexOf('--out') + 1] : 'play/cars';
const tex = args.includes('--tex') ? args[args.indexOf('--tex') + 1] : '512';
const meta = JSON.parse(readFileSync(glb.replace(/\.glb$/, '.json'), 'utf8'));
const tmp = mkdtempSync(join(tmpdir(), 'prop-'));
const dst = join(tmp, 'p.glb');
execFileSync('npx', ['--yes', '@gltf-transform/cli@4', 'optimize', glb, dst, '--compress', 'meshopt', '--texture-compress', 'webp', '--texture-size', tex,
  '--simplify', 'false', '--instance', 'false', '--flatten', 'false', '--join', 'false', '--palette', 'false'], { stdio: 'inherit' });
const w = { pos: [0, 0, 0], radius: 0.3, width: 0.2 };
const entry = { id, name: id, maker: '', role: 'prop', credit, editions: [], meta: { wheels: { FL: w, FR: w, RL: w, RR: w }, ...meta }, lod0: readFileSync(dst).toString('base64') };
rmSync(tmp, { recursive: true, force: true });
writeFileSync(join(out, `${id}.carpack.json`), JSON.stringify(entry));
const all = readdirSync(out).filter((f) => f.endsWith('.carpack.json')).sort();
const body = all.map((f) => `A.push(${readFileSync(join(out, f), 'utf8')});`).join('\n');
writeFileSync(join(out, 'cars.js'), `// APEX PURSUIT car pack, made by tools/car-import. Only share models you have the right to share.\n(function(){var A=window.__APEX_CARS__=window.__APEX_CARS__||[];\n${body}\n})();\n`);
console.log(`${resolve(out)}/cars.js: ${all.length} entries, ${Math.round(readFileSync(join(out, 'cars.js')).length / 1024)} kB`);
