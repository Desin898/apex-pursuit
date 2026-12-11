#!/usr/bin/env python3
"""Phase 11: update a car pack in place from cars-src/ (no Blender, no re-conversion).

    python3 tools/car-import/repack.py play/cars [dist/cars ...]

For each <id>.carpack.json in the folder: takes sound, tune, set and editions from
cars-src/<id>/car.json, merges cars-src/<id>/meta-extra.json into meta (exhaust tips, flame colour,
eye, cams) and puts cars-src/<id>/shadow.jpg in as the baked shadow. Then writes cars.js (and
cars-N.js parts of at most ~20 MB) exactly as pack.mjs does.
"""
import base64, json, os, re, sys

HEAD = '// APEX PURSUIT car pack, made by tools/car-import. Only share models you have the right to share.\n'
ROOT = os.path.join(os.path.dirname(__file__), '..', '..', 'cars-src')


def wrap(lines):
    return HEAD + '(function(){var A=window.__APEX_CARS__=window.__APEX_CARS__||[];\n' + '\n'.join(lines) + '\n})();\n'


for out in sys.argv[1:]:
    files = sorted(f for f in os.listdir(out) if f.endswith('.carpack.json'))
    for f in files:
        p = os.path.join(out, f)
        d = json.load(open(p))
        src = os.path.join(ROOT, d['id'])
        changed = []
        cj = os.path.join(src, 'car.json')
        if os.path.exists(cj):
            c = json.load(open(cj))
            for k in ('sound', 'tune', 'set', 'editions', 'name', 'maker', 'year'):
                if k in c and d.get(k) != c[k]:
                    d[k] = c[k]
                    changed.append(k)
        mx = os.path.join(src, 'meta-extra.json')
        if os.path.exists(mx):
            d.setdefault('meta', {}).update(json.load(open(mx)))
            changed.append('meta')
        sj = os.path.join(src, 'shadow.jpg')
        if os.path.exists(sj):
            sh = 'data:image/jpeg;base64,' + base64.b64encode(open(sj, 'rb').read()).decode()
            if d.get('shadow') != sh:
                d['shadow'] = sh
                changed.append('shadow')
        if changed:
            json.dump(d, open(p, 'w'), separators=(',', ':'), ensure_ascii=False)
            print(f'{out}/{f}: {", ".join(changed)}')
    parts, size = [[]], 0
    for f in files:
        line = 'A.push(' + open(os.path.join(out, f), encoding='utf8').read() + ');'
        if size + len(line) > 20e6 and parts[-1]:
            parts.append([])
            size = 0
        parts[-1].append(line)
        size += len(line)
    for f in os.listdir(out):
        if re.match(r'^cars-\d+\.js$', f):
            os.remove(os.path.join(out, f))
    for i, p in enumerate(parts[1:]):
        open(os.path.join(out, f'cars-{i + 1}.js'), 'w', encoding='utf8').write(wrap(p))
    more = ''.join(f"document.write('<script src=\"cars/cars-{i + 1}.js\"><\\/script>');\n" for i in range(len(parts) - 1))
    open(os.path.join(out, 'cars.js'), 'w', encoding='utf8').write(wrap(parts[0]) + more)
    print(f'{out}/cars.js: {len(files)} cars in {len(parts)} file(s)')
