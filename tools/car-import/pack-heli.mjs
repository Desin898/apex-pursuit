// 5D.1: put the police helicopter (tools/car-import/heli.py's .glb and .json) into a car pack.
//   node tools/car-import/pack-heli.mjs out/ec135.glb [--out play/cars]
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const args = process.argv.slice(2);
const glb = args[0];
const out = args.includes('--out') ? args[args.indexOf('--out') + 1] : 'play/cars';
const meta = JSON.parse(readFileSync(glb.replace(/\.glb$/, '.json'), 'utf8'));
const tmp = mkdtempSync(join(tmpdir(), 'heli-'));
const dst = join(tmp, 'h.glb');
execFileSync('npx', ['--yes', '@gltf-transform/cli@4', 'optimize', glb, dst, '--compress', 'meshopt', '--texture-compress', 'webp', '--texture-size', '1024',
  '--simplify', 'false', '--instance', 'false', '--flatten', 'false', '--join', 'false', '--palette', 'false'], { stdio: 'inherit' });
const w = { pos: [0, 0, 0], radius: 0.3, width: 0.2 };
const entry = { id: 'ec135', name: 'EC135', maker: 'Eurocopter', role: 'heli', editions: [], meta: { wheels: { FL: w, FR: w, RL: w, RR: w }, rotor: meta.rotor, tail: meta.tail }, lod0: readFileSync(dst).toString('base64') };
rmSync(tmp, { recursive: true, force: true });
writeFileSync(join(out, 'ec135.carpack.json'), JSON.stringify(entry));
const all = readdirSync(out).filter((f) => f.endsWith('.carpack.json')).sort();
const body = all.map((f) => `A.push(${readFileSync(join(out, f), 'utf8')});`).join('\n');
writeFileSync(join(out, 'cars.js'), `// APEX PURSUIT car pack, made by tools/car-import. Only share models you have the right to share.\n(function(){var A=window.__APEX_CARS__=window.__APEX_CARS__||[];\n${body}\n})();\n`);
console.log(`${resolve(out)}/cars.js: ${all.length} entries, ${Math.round(readFileSync(join(out, 'cars.js')).length / 1024)} kB`);
