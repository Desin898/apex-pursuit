# 9C: Tokyo screenshots for checking the city (headless Chrome, software WebGL).
#   python tools/tokyoshot.py <url> <out prefix> [time of day ...]
# The page must serve city/c_*.bin next to index.html.
import sys, json, asyncio
from playwright.async_api import async_playwright
URL, OUT = sys.argv[1], sys.argv[2]
TIMES = sys.argv[3:] or ['dusk']
# (sample, sideways, height, look ahead, look height, fov)
SPOTS = [(30, 0, 1.6, 12, 4.0, 62), (80, -3, 2.2, 14, 8.0, 62), (10, 0, 40, 40, 0.0, 60)]
# 10D: Tokyo free roam with traffic: are cars spawned, do they move, how does it look
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--mute-audio'])
        for tod in TIMES:
            ctx = await b.new_context(viewport={'width': 1280, 'height': 720})
            st = {'quality': 'high', 'qualityChosen': True, 'music': False, 'weather': 'clear', 'timeOfDay': tod, 'venue': 'tokyo', 'traffic': 'heavy'}
            await ctx.add_init_script("try{localStorage.setItem('apex-pursuit-settings-v1', JSON.stringify(%s))}catch(e){}" % json.dumps(st))
            pg = await ctx.new_page()
            errs = []
            pg.on('console', lambda m: errs.append(f'[{m.type}] {m.text}') if m.type in ('error',) else None)
            pg.on('pageerror', lambda e: errs.append(f'[pageerror] {e}'))
            await pg.goto(URL)
            await pg.wait_for_function('!!window.__apex && (__apex.screens.titleActive || __apex.screens.current==="home")', timeout=180000)
            await pg.keyboard.press('Enter')
            await pg.wait_for_function('__apex.screens.current==="home"', timeout=60000)
            await pg.evaluate("(()=>{const g=__apex;g.mode='free';g.beginRace(false);})()")
            await pg.wait_for_function("__apex.state==='playing'", timeout=120000)
            for _ in range(120):
                n = await pg.evaluate('(()=>{const c=window.__apexCityView;return c?c["chunks"].size+"/"+c["loading"].size+"/"+c["queue"].length:"none"})()')
                if n.split('/')[0] not in ('none', '0') and int(n.split('/')[0]) >= 6 and n.endswith('/0/0'): break
                await pg.wait_for_timeout(1000)
            print(tod, 'chunks', n, 'roam', await pg.evaluate('__apex.race.freeRoam'))
            q = """(()=>{const t=window.__apexCityView.traffic;if(!t)return 'no traffic';const c=t.cars.filter(c=>c.on);
const p=__apex.race.player.s;return JSON.stringify({n:c.length,target:t.target,net:!!t.net,near:c.map(c=>Math.round(Math.hypot(c.x-p.x,c.z-p.z))).sort((a,b)=>a-b).slice(0,6),
pos:c.slice(0,4).map(c=>[+c.x.toFixed(1),+c.z.toFixed(1),+c.v.toFixed(1)]),hit:c.filter(c=>c.hit).length})})()"""
            for k in range(4):
                await pg.wait_for_timeout(6000)
                print('  ', await pg.evaluate(q))
            await pg.screenshot(path=f'{OUT}{tod}-0.png')
            # look at the nearest few cars: a camera behind and above the nearest
            r = await pg.evaluate("""(()=>{const g=__apex;g.timeScale=0;g.rig.update=function(){};
const s=document.createElement('style');s.textContent='#hud,#hud *{display:none!important}';document.head.appendChild(s);
const t=window.__apexCityView.traffic;const p=g.race.player.s;const c=t.cars.filter(c=>c.on).sort((a,b)=>Math.hypot(a.x-p.x,a.z-p.z)-Math.hypot(b.x-p.x,b.z-p.z))[0];
if(!c)return 'none';const cam=g.rig.camera;cam.position.set(c.x-c.hx*9+c.hz*3,c.y+3.2,c.z-c.hz*9-c.hx*3);cam.up.set(0,1,0);cam.lookAt(c.x+c.hx*6,c.y+0.8,c.z+c.hz*6);cam.fov=50;cam.updateProjectionMatrix();return 'ok'})()""")
            await pg.wait_for_timeout(2500)
            await pg.screenshot(path=f'{OUT}{tod}-1.png')
            await pg.evaluate("""(()=>{const g=__apex;const p=g.race.player.s;const cam=g.rig.camera;cam.position.set(p.x+40,p.y+70,p.z+40);cam.lookAt(p.x,p.y,p.z);cam.fov=60;cam.updateProjectionMatrix()})()""")
            await pg.wait_for_timeout(2500)
            await pg.screenshot(path=f'{OUT}{tod}-2.png')
            for e in errs[:12]: print('  ', e)
            await ctx.close()
        await b.close()
asyncio.run(main())
