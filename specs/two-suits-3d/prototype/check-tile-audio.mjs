import { chromium } from 'playwright'
import { build } from 'esbuild'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { mkdir,writeFile } from 'node:fs/promises'

// Use actual game events and Web Audio mixing, with no audio-device dependency.
const out=new URL('../../../artifacts/two-suits-3d/',import.meta.url)
const {outputFiles}=await build({
  stdin:{resolveDir:fileURLToPath(new URL('.',import.meta.url)),contents:`
    export {createWashAudio} from './wash-audio.js'
    export {createWash} from './wash.js'
    export {opening} from './deal.js'
    export {deliveryTiming,delivery} from './delivery.js'`},
  globalName:'audioTest',bundle:true,minify:true,legalComments:'inline',write:false,format:'iife'
})
assert.match(outputFiles[0].text,/T-STUDIO/)
const browser=await chromium.launch()
try{
  const page=await browser.newPage()
  await page.addScriptTag({content:outputFiles[0].text})
  const rate=24000
  const {base64,...stats}=await page.evaluate(async rate=>{
    const {createWashAudio,createWash,opening,delivery,deliveryTiming}=window.audioTest
    const context=seconds=>new OfflineAudioContext(2,seconds*rate,rate)
    function level(b,from=0,to=b.duration*1000){
      let sum=0,peak=0,n=0
      for(let channel=0;channel<2;channel++){
        const samples=b.getChannelData(channel).subarray(from*rate/1000,to*rate/1000)
        for(const v of samples){peak=Math.max(peak,Math.abs(v));sum+=v*v;n++}
      }
      return {rms:Math.sqrt(sum/n),peak}
    }
    const game=context(12),audio=createWashAudio(game)
    const d=opening(()=>.45,{red:1,blue:1})
    const {duration}=delivery(d,()=>new Map(),16/9,true)
    const steps=d.dealSteps,deal={steps,duration,seat:d.wallStart}
    let now=0
    const table=createWash(d.physicalWall,energy=>audio.impact(energy,now),0)
    for(now=0;now<=1800;now+=20)table.tick(now)
    for(let i=0;i<4;i++)table.ready(i)
    table.stack(1800)
    audio.play('stack',{},1800)
    for(now=1820;now<=3280;now+=20)table.tick(now)
    audio.play('dice',{duration:1000},3300)
    const start=4650
    audio.play('deal',deal,start)
    audio.play('draw',{seat:0},9400)
    audio.play('drop',{seat:0},9880)
    audio.play('pong',{seat:1,duration:220},10250)
    audio.play('drop',{seat:1},10900)
    audio.play('kong',{seat:3,duration:315},11240)
    const b=await game.startRendering()
    const baseline=context(5),muted=context(5)
    // Former 958 Hz pitch bend, once per packet, at the old timer offsets.
    steps.forEach((_,i)=>{
      const t=.96+i*.212,o=baseline.createOscillator(),g=baseline.createGain()
      o.type='triangle'
      o.frequency.setValueAtTime(958,t)
      o.frequency.exponentialRampToValueAtTime(958*.64,t+.072)
      g.gain.setValueAtTime(0,t)
      g.gain.linearRampToValueAtTime(.038,t+.003)
      g.gain.exponentialRampToValueAtTime(.0001,t+.072)
      o.connect(g).connect(baseline.destination);o.start(t);o.stop(t+.077)
    })
    const m=createWashAudio(muted)
    m.play('deal',deal)
    m.stop()
    const impulse=async energy=>{
      const ctx=context(.25)
      createWashAudio(ctx).impact(energy)
      return level(await ctx.startRendering())
    }
    const pcm=new Int16Array(b.length*2)
    for(let i=0;i<2;i++)b.getChannelData(i).forEach((v,n)=>pcm[n*2+i]=Math.round(v*32767))
    const bytes=new Uint8Array(pcm.buffer)
    let text=''
    for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192))
    const timing=deliveryTiming
    const landings=steps.flatMap(({tiles},i)=>tiles.map((_,j)=>{
      const t=start+timing.start+timing.interval*i+timing.flight+timing.stagger*j
      return level(b,t,t+27).peak
    }))
    return {
      base64:btoa(text),all:level(b),soft:await impulse(.2),hard:await impulse(1),
      mute:level(await muted.startRendering()),wash:level(b,0,1800),
      lower:level(b,2650,2930),upper:level(b,2940,3270),dice:level(b,3900,4300),
      old:level(await baseline.startRendering(),0,duration),deal:level(b,start,start+duration),
      landings:landings.filter(p=>p>.06).length,sort:level(b,start+duration-420,start+duration),
      drop:level(b,9880,10000),pong:level(b,10380,10490),kong:level(b,11400,11600)
    }
  },rate)
  console.log(stats)
  assert.equal(stats.mute.peak,0)
  assert.equal(stats.landings,53)
  assert.ok(stats.all.peak<.8&&stats.hard.rms>stats.soft.rms*1.6)
  for(const stage of ['wash','lower','upper','dice','deal','sort','drop','pong','kong'])assert.ok(stats[stage].peak>.1,stage)
  assert.ok(stats.deal.rms>stats.old.rms*2)
  const header=Buffer.alloc(44),data=Buffer.from(base64,'base64')
  header.write('RIFF');header.writeUInt32LE(data.length+36,4);header.write('WAVEfmt ',8)
  header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(2,22)
  header.writeUInt32LE(rate,24);header.writeUInt32LE(rate*4,28);header.writeUInt16LE(4,32)
  header.writeUInt16LE(16,34);header.write('data',36);header.writeUInt32LE(data.length,40)
  await mkdir(out,{recursive:true})
  await writeFile(new URL('tile-audio.wav',out),Buffer.concat([header,data]))
}finally{await browser.close()}
