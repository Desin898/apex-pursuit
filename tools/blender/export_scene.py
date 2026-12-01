# Exports Hanagiri's static scenery (world space) for the Blender ground-shadow bake.
import asyncio, json, base64, os, sys
from playwright.async_api import async_playwright
OUT = sys.argv[1] if len(sys.argv) > 1 else 'bake/hanagiri'
SET = {'venue': 'hanagiri-pass', 'weather': 'clear', 'timeOfDay': 'dusk', 'raceType': 'circuit', 'music': False, 'radioVoice': False, 'quality': 'ultra'}
COLLECT = r"""(()=>{const g=__apex;g.scene.updateMatrixWorld(true);const W=g.world;const S=W.samples;
const pts=[];for(let i=0;i<S.length;i+=4)pts.push([S[i].x,S[i].z]);
const near=(b,m)=>{for(const p of pts){const dx=Math.max(b.min.x-p[0],0,p[0]-b.max.x),dz=Math.max(b.min.z-p[1],0,p[1]-b.max.z);if(dx*dx+dz*dz<m*m)return true}return false};
const isCar=r=>{let c=false;r.traverse(o=>{if(/^(body|wheel|cabin)_/.test(o.name))c=true});return c};
const skipTop=/^(winter-snow|winter-ice|road-snow|petal-carpet|waterfall|lantern-lights|peaks|sky|aurora|rain|snowfall)/;
window.__bk=[];const list=[];let id=0;
for(const top of g.scene.children){const tn=top.name||top.type;if(skipTop.test(tn)||isCar(top))continue;
 top.traverse(o=>{if(!(o.isMesh||o.isInstancedMesh))return;if(o.parent&&o.parent.isLOD&&o.parent.levels[0].object!==o)return;const m=o.material;if(!m||m.type==='ShaderMaterial'||m.transparent&&m.opacity<0.5)return;
  const geo=o.geometry;if(!geo.attributes.position)return;if(!geo.boundingBox)geo.computeBoundingBox();
  if(o.isInstancedMesh){const mats=[];const tmp=new o.matrixWorld.constructor();const bb=geo.boundingBox.clone();for(let i=0;i<o.count;i++){o.getMatrixAt(i,tmp);tmp.premultiply(o.matrixWorld);const b=bb.clone().applyMatrix4(tmp);if(near(b,260))mats.push(...tmp.elements)}if(!mats.length)return;
   window.__bk.push({o,mats});list.push({id:id++,top:tn,name:o.name,kind:'inst',n:mats.length/16,v:geo.attributes.position.count,role:tn==='trees'?'occluder':'occluder'});}
  else{const b=geo.boundingBox.clone().applyMatrix4(o.matrixWorld);if(!near(b,tn==='terrain'?320:260))return;
   const role=tn==='terrain'||/road|asphalt|verge|shoulder|ground/i.test(tn+o.name+(m.name||''))?'ground':'occluder';
   window.__bk.push({o});list.push({id:id++,top:tn,name:o.name,mat:m.name||'',kind:'mesh',v:geo.attributes.position.count,role})}});}
return JSON.stringify({n:S.length,list})})()"""
DATA = r"""(i=>{const e=window.__bk[i],o=e.o,geo=o.geometry;const pa=geo.attributes.position;const n=pa.count;const P=new Float32Array(n*3);const v=new o.matrixWorld.elements.constructor(3);
const b64=a=>{const u=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);let s='';for(let k=0;k<u.length;k+=32768)s+=String.fromCharCode.apply(null,u.subarray(k,k+32768));return btoa(s)};
const M=e.mats?null:o.matrixWorld.elements;for(let k=0;k<n;k++){const x=pa.getX(k),y=pa.getY(k),z=pa.getZ(k);if(M){P[k*3]=M[0]*x+M[4]*y+M[8]*z+M[12];P[k*3+1]=M[1]*x+M[5]*y+M[9]*z+M[13];P[k*3+2]=M[2]*x+M[6]*y+M[10]*z+M[14]}else{P[k*3]=x;P[k*3+1]=y;P[k*3+2]=z}}
let I;if(geo.index){I=new Uint32Array(geo.index.array)}else{I=new Uint32Array(n);for(let k=0;k<n;k++)I[k]=k}
return JSON.stringify({p:b64(P),i:b64(I),m:e.mats?b64(new Float32Array(e.mats)):null})})"""
TRACK = r"""JSON.stringify({half:__apex.world.halfWidth,s:__apex.world.samples.filter((_,i)=>i%2==0).map(q=>[+q.x.toFixed(2),+q.y.toFixed(2),+q.z.toFixed(2)])})"""
async def main():
    os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--mute-audio'])
        ctx = await b.new_context(viewport={'width': 640, 'height': 360})
        await ctx.add_init_script("try{localStorage.setItem('apex-pursuit-settings-v1', JSON.stringify(%s))}catch(e){}" % json.dumps(SET))
        pg = await ctx.new_page()
        await pg.goto('http://localhost:8902/ApexPursuit.html')
        await pg.wait_for_function('!!window.__apex && (__apex.screens.titleActive || __apex.screens.current==="home")', timeout=240000)
        await pg.evaluate("__apex.post.render=()=>{}")
        await pg.evaluate("(()=>{const g=__apex;g.screens.show('event');return 1})()")
        await pg.wait_for_timeout(800)
        await pg.evaluate("document.getElementById('event-start').click()")
        await pg.wait_for_function("__apex.state==='playing'", timeout=240000)
        await pg.wait_for_timeout(3000)
        meta = json.loads(await pg.evaluate(COLLECT))
        meta['track'] = json.loads(await pg.evaluate(TRACK))
        tot = 0
        for e in meta['list']:
            d = json.loads(await pg.evaluate(DATA, e['id']))
            fn = f"m{e['id']:04d}.bin"
            P = base64.b64decode(d['p']); I = base64.b64decode(d['i']); Mx = base64.b64decode(d['m']) if d['m'] else b''
            e['file'] = fn; e['np'] = len(P)//12; e['ni'] = len(I)//4; e['nm'] = len(Mx)//64
            with open(f'{OUT}/{fn}', 'wb') as f: f.write(P); f.write(I); f.write(Mx)
            tot += len(P)+len(I)+len(Mx)
        json.dump(meta, open(f'{OUT}/manifest.json', 'w'))
        print('meshes', len(meta['list']), 'MB', round(tot/1e6, 1))
        from collections import Counter
        print(Counter((e['top'], e['role']) for e in meta['list']).most_common(40))
        await b.close()
asyncio.run(main())
