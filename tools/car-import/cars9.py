"""Phase 9: the 13 new cars. Writes cars-src/<id>/{rules.json, car.json, build.txt} for each and
(with "run") preps, converts and packs them:  python3 cars.py [run] [id,id,...]"""
import json, os, sys, subprocess, glob, math

REPO = '/home/claude/apex-pursuit'
SRC = '/home/claude/cars9/src'
WORK = '/home/claude/cars9/work'
os.makedirs(WORK, exist_ok=True)

# id, folder, name, maker, year, length m, hp, Nm, redline, kg, top km/h, price CR, prep cfg, slot rules, editions
# Slots for the CSR2-style models (Ddiaz Design and others): textures for the wheels, trim and badges.
def csr2(extra=()):
    return list(extra) + [
        ['(Paint_Material|PaintTNR)', 'paint'],
        ['Wheel1A_Tire', 'tyre'],
        ['Wheel1A', 'tex1'],
        ['(calliper|caliper|calipe_color|CalliperGloss)', 'caliper'],
        ['(Window|light_glass|GlassClear|win_int)', 'glass'],
        ['(red_glass|red_rear)', 'tail'],
        ['Light', 'head'],
        ['Carbon', 'carbon'],
        ['Coloured', 'tex2'],
        ['Badge', 'emblem'],
        ['cabin:Interior', 'tex3'],
        ['cabin:', 'int'],
        ['Grille', 'trim'],
        ['(Engine|CHROME)', 'metal'],
        ['.*', 'black'],
    ]

def tex(folder, *pats):
    """first texture in the model's folder whose name matches each pattern (baseColor)"""
    out = []
    td = os.path.join(SRC, folder, 'textures')
    files = sorted(os.listdir(td)) if os.path.isdir(td) else []
    for p in pats:
        hit = [f for f in files if p.lower() in f.lower() and 'basecolor' in f.lower()]
        out.append(hit[0] if hit else None)
    return out

def csr2_tex(folder):
    w, c, i, b, cb = tex(folder, 'Wheel1A', 'Coloured', 'Interior', 'Badge', 'Carbon')
    return {k: v for k, v in dict(tex1=w, tex2=c, tex3=i, emblem=b, carbon=cb).items() if v}

def ed(i, name, tag, num, color, paint, rim=0x1b1c20, cal=0xc8141c, finish='gloss'):
    return dict(id=i, name=name, tagline=tag, number=num, paint=paint, color=color, finish=finish, rim=rim, caliper=cal)

CARS = [
    dict(id='w1', folder='2025_mclaren_w1', name='W1', maker='McLaren', year=2025, length=4.635, hp=1258, nm=1340, rpm=9200, kg=1399, top=350, price=950000,
         cfg=dict(tyre='Wheel1A', rear='red_glass'), slots=csr2(), tex='csr2', drop='amiss_mps', sound='x1',
         editions=[ed('papaya', 'Papaya', 'The F1 car\'s orange over bare carbon. 1258 hp of hybrid V8.', 1, 0xff8000, 3, 0x1b1c20, 0xff8000),
                   ed('stealth', 'Stealth', 'Satin black and carbon, nothing to look at but the speed.', 17, 0x15171b, 5, 0x15171b, 0xe0e0e0, 'matte')]),
    dict(id='db12', folder='2024_aston_martin_db12', name='DB12', maker='Aston Martin', year=2024, length=4.725, hp=671, nm=800, rpm=7000, kg=1685, top=325, price=245000,
         cfg=dict(tyre='Wheel1A', rear='red_glass'), slots=csr2([['int_Color', 'int']]), tex='csr2', sound='x1',
         editions=[ed('gt', 'GT', 'A super tourer: twin-turbo V12 manners, V8 punch.', 12, 0x1f5a3c, 6, 0x2a2b2f, 0x111111, 'metallic'),
                   ed('silver', 'Silver Birch', 'The colour every Aston should come in.', 7, 0xbfc3c7, 1, 0x2a2b2f, 0xc8141c, 'metallic')]),
    dict(id='tourbillon', folder='2026_bugatti_tourbillon', name='Tourbillon', maker='Bugatti', year=2026, length=4.671, hp=1775, nm=1600, rpm=9000, kg=1995, top=420, price=3600000,
         cfg=dict(tyre='Wheel1A', rear='red_glass'), slots=csr2([['col_2', 'tex2']]), tex='csr2', sound='x1',
         editions=[ed('launch', 'Launch', 'A naturally aspirated V16 and three motors. 1775 hp.', 16, 0x1d3f7a, 4, 0x1b1c20, 0x2a6cff, 'metallic'),
                   ed('noir', 'Noir', 'Black on black, the C line in polished aluminium.', 1, 0x0c0d10, 5, 0x0c0d10, 0xd8d8d8, 'pearl')]),
    dict(id='veyron', folder='2014_bugatti_veyron_legend_ettore_bugatti', name='Veyron Legend', maker='Bugatti', year=2014, length=4.462, hp=1200, nm=1500, rpm=6400, kg=1990, top=408, price=2100000,
         cfg=dict(tyre='Wheel1A', rear='RED_GLASS'), slots=csr2([['BLUE_COL', 'paint']]), tex='csr2', sound='x1',
         editions=[ed('ettore', 'Ettore Bugatti', 'The Legend edition: two-tone blue, horseshoe grille, 1200 hp.', 1, 0x1a2c5c, 4, 0xc0c4ca, 0x1a2c5c, 'metallic')]),
    dict(id='jesko', folder='2020_koenigsegg_jesko', name='Jesko', maker='Koenigsegg', year=2020, length=4.61, hp=1600, nm=1500, rpm=8500, kg=1420, top=430, price=3000000,
         cfg=dict(tyre='mm_tyre1', rear='zzz', front='-y'), slots=[['mm_ext1', 'paint'], ['mm_tyre1', 'tyre'], ['mm_wheel1', 'rim'], ['mm_rotor1', 'disc'],
                                                                     ['(mm_windows1|Glass_Blask)', 'glass'], ['mm_lights1', 'head'], ['CARBON', 'carbon'],
                                                                     ['mm_badges1', 'emblem'], ['cabin:', 'int'], ['.*', 'black']],
         textures=dict(carbon='CARBON_baseColor.png', emblem='jeskoVehicle_Exterior_mm_badges1_baseColor.png'), sound='x1',
         editions=[ed('attack', 'Attack', 'The track Jesko: the wing, the downforce, 1600 hp on E85.', 1, 0xe8e8ea, 0, 0x1b1c20, 0xf2b705),
                   ed('orange', 'Tang Orange', 'Koenigsegg orange over carbon.', 19, 0xff6a1a, 3, 0x1b1c20, 0x1b1c20)]),
    dict(id='valhalla', folder='2026_aston_martin_valhalla', name='Valhalla', maker='Aston Martin', year=2026, length=4.727, hp=998, nm=1100, rpm=7200, kg=1655, top=350, price=900000,
         cfg=dict(tyre='(AMAT_Tire|Wheel1A)', rear='zzz', front='-y'), slots=[['AMAT_Car_Paint', 'paint'], ['Wheel1A', 'tex1'], ['AMAT_Tire', 'tyre'], ['AMAT_Hub', 'rim'],
                                                                                ['AMAT_Disk', 'disc'], ['(glass|Glass)', 'glass'], ['Light', 'head'],
                                                                                ['Carbon', 'carbon'], ['cabin:', 'int'], ['.*', 'black']],
         tex='val', sound='x1',
         editions=[ed('podium', 'Podium Green', 'A mid-engined hybrid V8 with the F1 team\'s green.', 7, 0x0f4a3a, 6, 0x1b1c20, 0xd8ff3a, 'metallic')]),
    dict(id='vulcan', folder='aston_martin_vulcan', name='Vulcan', maker='Aston Martin', year=2016, length=4.807, hp=820, nm=780, rpm=7750, kg=1350, top=360, price=2300000,
         cfg=dict(tyre='^WHEEL$', rear='TAILLIGHT', caliper='CALIPER'), slots=[['^CAR_PAINT', 'paint'], ['WHEEL', 'rim'], ['DISK', 'disc'], ['CALIPER', 'caliper'],
                                                                              ['GLASS', 'glass'], ['TAILLIGHT', 'tail'], ['(HEADLIGHT|REFLECTOR|leds)', 'head'],
                                                                              ['CARBON', 'carbon'], ['MIRROR', 'mirror'], ['cabin:', 'int'], ['.*', 'black']],
         sound='x1', editions=[ed('track', 'Track', 'Track-only V12: 820 hp, no road car rules.', 21, 0x2a2e33, 1, 0x1b1c20, 0xff3030, 'metallic')]),
    dict(id='m4wb', folder='bmw_m4_widebody_modified', name='M4 Widebody', maker='BMW', year=2021, length=4.85, hp=650, nm=750, rpm=7200, kg=1700, top=305, price=110000,
         cfg=dict(tyre='EXT_tyre', rear='(EXT_TL|red_glass)', caliper='brake_calipers'), slots=[['PaintTNR', 'paint'], ['EXT_tyre', 'tyre'], ['(EXT_RIM|apex_rim|Wheel_Paint)', 'rim'],
                                                                                          ['brake_calipers', 'caliper'], ['Brake_Disk', 'disc'],
                                                                                          ['(glass|GLASS)', 'glass'], ['(EXT_TL|red_glass|ext_red|wmit_red)', 'tail'],
                                                                                          ['(EXT_HL|Lightfr)', 'head'], ['(Carbon|CARBON)', 'carbon'],
                                                                                          ['(EXHAUST|CHROME)', 'dark_chrome'], ['cabin:', 'int'], ['.*', 'black']],
         sound='x1', editions=[ed('tnr', 'Widebody', 'Arches out, wing up, 650 hp from the straight six.', 4, 0x1e5bd6, 4, 0x1b1c20, 0xc8141c, 'metallic'),
                               ed('frozen', 'Frozen Grey', 'Matte grey, red calipers, a street car with a race car\'s stance.', 82, 0x6b6e72, 1, 0x15171b, 0xc8141c, 'matte')]),
    dict(id='gemera', folder='free_koenigsegg_gemera', name='Gemera', maker='Koenigsegg', year=2024, length=4.975, hp=1700, nm=1500, rpm=8500, kg=1850, top=400, price=2000000,
         cfg=dict(tyre='^Tires$', rear='zzz', front='+y', caliper='zzz'), slots=[['^Main_Body$', 'paint'], ['Tires', 'tyre'], ['disk', 'disc'], ['Windows', 'glass'],
                                                                              ['HeadlightTail', 'head'], ['Carbon', 'carbon'], ['Yellow_Plastics', 'tex1'],
                                                                              ['cabin:', 'int'], ['.*', 'black']],
         textures=dict(tex1='Yellow_Plastics_Interior_and_others_baseColor.png'), sound='x1',
         editions=[ed('mega', 'Mega Car', 'Four seats, 1700 hp, a twin-turbo V8 and three motors.', 4, 0xf2f2f2, 0, 0x1b1c20, 0xf2b705)]),
    dict(id='aventador', folder='lamborghini_aventador', name='Aventador', maker='Lamborghini', year=2012, length=4.78, hp=700, nm=690, rpm=8500, kg=1575, top=350, price=400000,
         cfg=dict(tyre='^Tires$', rear='Red_Lights', caliper='Brake_2'), slots=[['^Body$', 'paint'], ['^Tires', 'tyre'], ['(Hubcap|Wheel_Screw)', 'rim'], ['Brake_2', 'caliper'],
                                                                             ['Brake_disk', 'disc'], ['(Window_Glass|Glass_Lights|Front_Light_Lens)', 'glass'],
                                                                             ['(Red_Lights|Orange_Lights)', 'tail'], ['Front_Light', 'head'], ['Carbon', 'carbon'],
                                                                             ['Chrome', 'chrome'], ['(Aluminum|Gold)', 'metal'], ['Mirror', 'mirror'], ['cabin:', 'int'], ['.*', 'black']],
         sound='x1', decimate=[['.*', 0.4]],
         editions=[ed('lp700', 'LP 700-4', 'A naturally aspirated V12 behind your head. 700 hp.', 7, 0x7fbf2a, 6, 0x15171b, 0xf2b705, 'pearl'),
                   ed('arancio', 'Arancio', 'Lamborghini orange, black wheels.', 70, 0xff6a00, 3, 0x15171b, 0x15171b)]),
    dict(id='mc720s', folder='mclaren_720s_spider', name='720S Spider', maker='McLaren', year=2019, length=4.543, hp=710, nm=770, rpm=8500, kg=1468, top=341, price=330000,
         cfg=dict(tyre='^Tire$', rear='Red_car_lights', caliper='zzz'), slots=[['Car_Paint', 'paint'], ['^Tire', 'tyre'], ['Break_Disc', 'disc'],
                                                                             ['(Glass|glass|windshield)', 'glass'], ['Red_car_lights', 'tail'],
                                                                             ['(Bulb|ambiant)', 'head'], ['Carbon', 'carbon'], ['Car_chrome', 'chrome'],
                                                                             ['Brushed_Aluminium', 'metal'], ['mirrors', 'mirror'], ['cabin:', 'int'], ['.*', 'black']],
         sound='x1', decimate=[['.*', 0.22]],
         editions=[ed('spider', 'Spider', 'The roof folds away in eleven seconds. 710 hp.', 72, 0xd8d8d8, 0, 0x2a2b2f, 0xff8000, 'pearl'),
                   ed('azores', 'Azores', 'Deep McLaren blue with orange calipers.', 7, 0x173a6e, 4, 0x15171b, 0xff8000, 'metallic')]),
    dict(id='huayra', folder='pagani_huayra_r', name='Huayra R', maker='Pagani', year=2021, length=4.7, hp=850, nm=750, rpm=9000, kg=1050, top=350, price=3100000,
         cfg=dict(tyre='Wheel1A_Tire', rear='red_rear_glass', caliper='(caliper|Calliper)'), slots=csr2([['body1', 'paint'], ['body2', 'carbon'], ['rim_black', 'rim_dark'], ['rim_chrome', 'rim'], ['Rotor|Brake_Disk', 'disc']]),
         tex='csr2', sound='x1',
         editions=[ed('r', 'R', 'A track-only V12 that revs to 9000. 850 hp, 1050 kg.', 6, 0x0f1a2a, 4, 0x1b1c20, 0xc8141c, 'metallic')]),
]


def gears(top_kmh, rpm, radius=0.34):
    """gear ratios whose top gear reaches top speed a little before the redline"""
    v = top_kmh / 3.6 * 1.06
    overall_top = (rpm * 2 * math.pi / 60) * radius / v
    final = 3.8
    top = overall_top / final
    first = top * 4.2
    n = 7
    ratios = [round(first * (top / first) ** (i / (n - 1)), 3) for i in range(n)]
    return ratios, final


def write(c):
    d = os.path.join(REPO, 'cars-src', c['id'])
    os.makedirs(d, exist_ok=True)
    rules = dict(front='-y', drop=c.get('drop', '^$'), wheels=dict(tyre='^tyre_', rim='^rim_none$', brake='^brake_'),
                 steer='^$', cabin=c.get('cabin', '(Interior|INT_|_int|Seat|cab1|leather|Dash|Tela_Int|ALCANTRA)'), under='^$',
                 slots=c['slots'], decimate=c.get('decimate', [['.*', 0.5]]), lod1=dict(body=0.14, cabin=0.06, wheel=0.14))
    if c.get('tex') == 'csr2':
        rules['textures'] = csr2_tex(c['folder'])
    elif c.get('tex') == 'val':
        (w,) = tex(c['folder'], 'Wheel1A')
        rules['textures'] = {'tex1': w} if w else {}
    else:
        rules['textures'] = c.get('textures', {})
    json.dump(rules, open(os.path.join(d, 'rules.json'), 'w'), indent=1)
    gr, fd = gears(c['top'], c['rpm'])
    # the game's torque units: the GT3 RS (525 hp at 8500, 465 Nm) runs at 404
    k = 404 / 465
    hp_ratio = c['hp'] / 525
    torque = round(404 * hp_ratio * (8500 / c['rpm']) / 0.93, 1)
    drag = round(0.502 * hp_ratio * (296 / c['top']) ** 3, 3)
    car = dict(id=c['id'], name=c['name'], maker=c['maker'], year=c['year'], sound=c['sound'], price=c['price'],
               set=dict(torque=torque, idleRpm=900, redlineRpm=c['rpm'], upshiftRpm=c['rpm'] - 200, gearRatios=gr, finalDrive=fd,
                        mass=c['kg'], dragCoef=drag, downforce=round(1.0 + (c['top'] > 340) * 0.3 + (c['kg'] < 1500) * 0.2, 2), shiftTime=0.07,
                        torqueCurve=[[0, 0.45], [1500, 0.62], [3000, 0.82], [4500, 0.95], [round(c['rpm'] * 0.72), 1.0], [round(c['rpm'] * 0.9), 0.96], [c['rpm'], 0.88]]),
               tune=dict(gripAsphalt=round(1.0 + min(0.12, (c['top'] - 300) / 1000 + (1500 - c['kg']) / 6000), 3), yawInertia=round(c['kg'] / 1450, 3)),
               editions=c['editions'], credit=None)
    src = json.load(open(os.path.join(SRC, c['folder'], 'scene.gltf')))
    car['credit'] = open(os.path.join(SRC, c['folder'], 'license.txt')).read().strip()[:600]
    json.dump(car, open(os.path.join(d, 'car.json'), 'w'), indent=1, ensure_ascii=False)
    return d


def run(c):
    d = write(c)
    blend = os.path.join(WORK, c['id'] + '.blend')
    out = os.path.join(WORK, c['id'])
    cfg = dict(c['cfg'], length=c['length'], force_scale=True)
    def bl(*args):
        r = subprocess.run(['python3', '/home/claude/cars9/runbl.py', *args], capture_output=True, text=True)
        lines = [l for l in (r.stdout + r.stderr).splitlines() if any(t in l for t in ('SCALE', 'TURN', 'WHEEL', 'PARTS', 'SAVED', 'NO REAR', 'expected', 'could not', 'Error', 'tris', 'TRIS', 'Traceback', 'no tyre'))]
        print('\n'.join('   ' + l for l in lines[-14:]), flush=True)
        return r.returncode
    print('==', c['id'], flush=True)
    if bl(f'{REPO}/tools/car-import/prep9.py', '--', os.path.join(SRC, c['folder'], 'scene.gltf'), blend, '--cfg', json.dumps(cfg)):
        return False
    if bl(f'{REPO}/tools/car-import/convert.py', blend, '--', out, '--rules', os.path.join(d, 'rules.json'), '--textures', os.path.join(SRC, c['folder'], 'textures')):
        return False
    subprocess.run(['cp', os.path.join(d, 'car.json'), out])
    r = subprocess.run(['node', f'{REPO}/tools/car-import/pack.mjs', out, '--out', f'{REPO}/play/cars', '--out', f'{REPO}/dist/cars', '--tex', '1024'], cwd=REPO, capture_output=True, text=True)
    print('   pack', r.returncode, (r.stdout + r.stderr).strip().splitlines()[-2:], flush=True)
    return r.returncode == 0


if __name__ == '__main__':
    pick = sys.argv[2].split(',') if len(sys.argv) > 2 else None
    for c in CARS:
        if pick and c['id'] not in pick:
            continue
        if len(sys.argv) > 1 and sys.argv[1] == 'run':
            run(c)
        else:
            write(c)
