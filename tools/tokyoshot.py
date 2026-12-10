# 9C: Tokyo screenshots for checking the city (headless Chrome, software WebGL).
#   python tools/tokyoshot.py <url> <out prefix> [time of day ...]
# The page must serve city/c_*.bin next to index.html.
import sys, json, asyncio
from playwright.async_api import async_playwright
URL, OUT = sys.argv[1], sys.argv[2]
TIMES = sys.argv[3:] or ['dusk']
# (sample, sideways, height, look ahead, look height, fov)
SPOTS = [(30, 0, 1.6, 12, 4.0, 62), (80, -3, 2.2, 14, 8.0, 62), (10, 0, 40, 40, 0.0, 60)]
START = """new Promise(r=>{__apex.screens.show('event');setTimeout(()=>{document.getElementById('event-start').click();
const t=setInterval(()=>{const g=__apex;if(g.state==='playing'&&!g.race.held){clearInterval(t);r('racing')}},100)},800)})"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--mute-audio'])
        for tod in TIMES:
            weather = 'rain' if tod.endswith('-rain') else 'clear'
            t = tod.replace('-rain', '')
            ctx = await b.new_context(viewport={'width': 1280, 'height': 720})
            st = {'quality': 'high', 'qualityChosen': True, 'music': False, 'raceType': 'circuit', 'weather': weather, 'timeOfDay': t, 'laps': 1, 'rivals': False, 'venue': 'tokyo'}
            await ctx.add_init_script("try{localStorage.setItem('apex-pursuit-settings-v1', JSON.stringify(%s))}catch(e){}" % json.dumps(st))
            pg = await ctx.new_page()
            errs = []
            pg.on('console', lambda m: errs.append(f'[{m.type}] {m.text}') if m.type in ('error',) else None)
            pg.on('pageerror', lambda e: errs.append(f'[pageerror] {e}'))
            await pg.goto(URL)
            await pg.wait_for_function('!!window.__apex && (__apex.screens.titleActive || __apex.screens.current==="home")', timeout=180000)
            await pg.keyboard.press('Enter')
            await pg.wait_for_function('__apex.screens.current==="home"', timeout=60000)
            print(tod, await pg.evaluate(START))
            await pg.evaluate('__apex.timeScale=0')
            # wait for the chunks round the start
            for _ in range(120):
                n = await pg.evaluate('(()=>{const c=window.__apexCityView;return c?c["chunks"].size+"/"+c["loading"].size+"/"+c["queue"].length:"none"})()')
                if n.split('/')[0] not in ('none', '0') and int(n.split('/')[0]) >= 6 and n.endswith('/0/0'): break
                await pg.wait_for_timeout(1000)
            print('  chunks', n)
            await pg.wait_for_timeout(3000)
            await pg.screenshot(path=f'{OUT}{tod}-0.png')
            # fixed spots along the route: street level, a little higher, and from above
            await pg.evaluate("""(()=>{const g=__apex;g.rig.update=function(){};
const s=document.createElement('style');s.textContent='#hud,#hud *{display:none!important}';document.head.appendChild(s)})()""")
            for k, (i, off, h, ahead, lh, fov) in enumerate(SPOTS):
                await pg.evaluate(f"""(()=>{{const S=__apex.world.samples,N=S.length,a=S[{i}%N],b=S[({i}+{ahead})%N];const c=__apex.rig.camera;
c.position.set(a.x+a.nx*{off},(a.y||0)+{h},a.z+a.nz*{off});c.up.set(0,1,0);c.lookAt(b.x+b.nx*{off},(b.y||0)+{lh},b.z+b.nz*{off});c.fov={fov};c.updateProjectionMatrix();return 'ok'}})()""")
                await pg.wait_for_timeout(2500)
                await pg.screenshot(path=f'{OUT}{tod}-{k + 1}.png')
            for e in errs[:20]: print('  ', e)
            await ctx.close()
        await b.close()
asyncio.run(main())
