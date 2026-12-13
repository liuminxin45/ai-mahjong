import { chromium } from 'playwright'
import { build } from 'esbuild'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'

const bank=JSON.parse(await readFile(new URL('voice-bank.json',import.meta.url),'utf8'))
const actors=['yao','qian','jie','min']
const keys=['pong','pass','hu','self','kong','concealed']
for(let n=1;n<=9;n++)keys.push(n+'p',n+'s')
const labels={}
for(const id of actors)for(const key of keys){
  assert.ok(bank[id][key])
  labels[bank[id][key]]=id+'/'+key
}
assert.equal(Object.keys(labels).length,96)
const out=new URL('../../../artifacts/two-suits-3d/',import.meta.url)
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  const p=await browser.newPage({viewport:{width:1344,height:756},hasTouch:true})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  // Observe scheduled audio from the playable bundle, including cache hits.
  await p.addInitScript(labels=>{
    const ids=new WeakMap(), decode=AudioContext.prototype.decodeAudioData
    const start=AudioBufferSourceNode.prototype.start
    window.played=[]
    AudioContext.prototype.decodeAudioData=function(bytes,...args){
      const key=labels[btoa(String.fromCharCode(...new Uint8Array(bytes)))]
      return decode.call(this,bytes,...args).then(b=>{ids.set(b,key);return b})
    }
    AudioBufferSourceNode.prototype.start=function(t,...args){
      const id=ids.get(this.buffer)
      if(id)window.played.push({id,t,end:t+this.buffer.duration})
      return start.call(this,t,...args)
    }
  },labels)
  // Drive only the game clock. Audio decoding still runs in the browser.
  // A slow renderer must not allow the next bot draw into a different example.
  const start=new Date('2026-12-13T00:00:00Z')
  await p.clock.install({time:start})
  await p.clock.pauseAt(new Date(+start+1000))
  await p.goto(new URL('table.html',import.meta.url).href)
  const tick=ms=>p.clock.fastForward(ms)
  async function until(selector){
    const el=p.locator(selector)
    for(let i=0;i<85&&!await el.isVisible();i++)await tick(410)
    assert.ok(await el.isVisible(),selector)
  }
  const shot=async name=>{
    await tick(540)
    await p.screenshot({path:fileURLToPath(new URL(name+'.png',out))})
    console.log(name)
  }
  const tap=async s=>{
    await until(s)
    await p.locator(s).tap()
  }
  const heard=async expected=>{
    for(let i=0;i<150&&await p.evaluate(()=>window.played.length)<expected.length;i++){
      await new Promise(resolve=>setTimeout(resolve,25))
    }
    const played=await p.evaluate(()=>window.played.splice(0))
    assert.deepEqual(played.map(a=>a.id),expected)
    for(let i=1;i<played.length;i++)assert.ok(played[i].t>=played[i-1].end)
    console.log('heard',expected.join(' '))
  }
  await shot('all')
  const invalid=await p.evaluate(async labels=>{
    const ctx=new AudioContext(), failures=[]
    for(const [s,id] of Object.entries(labels)){
      const b=await ctx.decodeAudioData(Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer)
      if(b.duration<.12||b.duration>2||!b.getChannelData(0).some(x=>Math.abs(x)>.04))failures.push(id)
    }
    await ctx.close()
    return failures
  },labels)
  assert.deepEqual(invalid,[])
  await tap('#audio')
  for(const id of actors){
    await tap('[data-actor='+id+']')
    await heard([id+'/7p'])
  }
  await p.setViewportSize({width:844,height:390})
  await tap('#calls')
  await tap('[data-actor=jie]')
  await shot('cast-small')
  assert.deepEqual(await p.evaluate(()=>window.played),[])
  await tap('#calls')
  const sample=async id=>{await tap('#info');await tap('[data-case='+id+']')}
  const nine=async()=>{
    await p.touchscreen.tap(711,314)
    await p.locator('#say',{hasText:'打九条'}).waitFor()
    assert.deepEqual(await p.evaluate(()=>window.played),[])
    await p.touchscreen.tap(711,314)
    await until('.hu')
  }
  await sample('mid')
  assert.match(await p.locator('#player').textContent(),/杰哥/)
  await shot('four-cast')
  await nine()
  await tap('.hu')
  await shot('flat')
  await until('#sheet[open] #content')
  await p.locator('#content',{hasText:'三家已胡'}).waitFor()
  await heard(['jie/9s','yao/9p','jie/hu','qian/5s','min/self','yao/8p','qian/hu'])
  await tap('#ok')
  await nine()
  await tap('.pass')
  await tap('.pong')
  await heard(['jie/9s','yao/9p','jie/pass','qian/5s','jie/pong'])
  await tap('#audio')
  await sample('open')
  await tap('.kong')
  await tap('.hu')
  await heard(['jie/concealed','jie/self'])
  await sample('rob')
  await tap('.kong')
  await tick(650)
  await heard(['jie/kong','yao/hu'])

  // Exercise simultaneous claims without depending on a random multi-win deal.
  const script=await build({
    entryPoints:[fileURLToPath(new URL('callouts.js',import.meta.url))],
    bundle:true,write:false,format:'iife',globalName:'audioTest'
  })
  await p.goto('about:blank')
  await p.addScriptTag({content:script.outputFiles[0].text})
  await p.evaluate(()=>{
    const ctx=new AudioContext()
    const caller=window.audioTest.createCaller(()=>ctx,()=>{throw Error('decode failed')})
    caller.say('yao',0,'6p')
    caller.say('jie',1,'hu')
    caller.say('min',2,'hu')
    caller.say('qian',3,'hu')
  })
  await heard(['yao/6p','jie/hu','min/hu','qian/hu'])
  assert.deepEqual(errors,[])
  console.log('OK 96 recordings, selection, mute, calls and order, offline')
}finally{await browser.close()}
