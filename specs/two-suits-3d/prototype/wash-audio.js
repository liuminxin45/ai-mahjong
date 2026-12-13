/*! Mahjong sounds © みんなの創作支援サイトＴスタ / T-STUDIO
 * https://t-studio-tst.itch.io/free-sound-mahjong-sound-pack
 * https://tnosite.com/agreement/
 * Edited for this game from the six recorded/tstudio clips listed at
 * https://github.com/yatools/majiang-ai-coach/blob/main/public/audio/manifest.json
 * For use in the game only. Do not redistribute as a sound library or register with Content ID.
 */
import bank from './tile-bank.json' with {type:'json'}
import { deliveryTiming } from './delivery.js'

// Short PCM clips can start on the first gesture, including from a file: URL.
// Share the decoded samples between hands, never the scheduled sources.
const cache=new Map()
function clip(ctx,id){
  if(!cache.has(id)){
    const bytes=atob(bank[id])
    const tile=id.startsWith('tile-')
    const buffer=ctx.createBuffer(1,bytes.length/2,bank.rate)
    const samples=buffer.getChannelData(0)
    for(let i=0;i<bytes.length/2;i++){
      const value=bytes.charCodeAt(i*2)|(bytes.charCodeAt(i*2+1)<<8)
      samples[i]=(value>=32768?value-65536:value)/32768
    }
    // The close-miked clips carry the hard click. Excite a short, damped
    // table resonance at that click, once per sample rather than per frame.
    if(tile){
      const number=Number(id.at(-1))-1
      const onset=samples.findIndex((v,i)=>i>=attacks[number]*bank.rate&&Math.abs(v)>.14)
      for(let i=onset;i>=0&&i<samples.length;i++){
        const t=(i-onset)/bank.rate
        const phase=t*2*Math.PI*(.97+.02*number)
        samples[i]+=(1-Math.exp(-1700*t))*(
          .076*Math.sin(phase*208)*Math.exp(-112*t)+
          .085*Math.sin(phase*649)*Math.exp(-223*t)+
          .089*Math.sin(phase*1523)*Math.exp(-286*t))
      }
    }
    cache.set(id,buffer)
  }
  return cache.get(id)
}

const pan=[0,.39,0,-.39], distance=[1,.89,.78,.89]
// Skip the preliminary handling sound when aligning the hard edge to contact.
const attacks=[.105,.153,.146,.136]
export function createWashAudio(ctx){
  const bus=ctx.createGain()
  const felt=ctx.createBiquadFilter()
  felt.type='highshelf'
  felt.frequency.value=5200
  felt.gain.value=-1.5
  bus.connect(felt).connect(ctx.destination)
  const live=new Set()
  let seed=9081,previous=-1,last=-Infinity,stackStart=-Infinity
  // This must never consume random numbers from the game.
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  function sound(id,at,gain,side,rate,offset=0,length=0){
    const source=ctx.createBufferSource(),volume=ctx.createGain()
    source.buffer=clip(ctx,id)
    source.playbackRate.value=rate
    source.connect(volume)
    if(ctx.createStereoPanner){
      const stereo=ctx.createStereoPanner()
      stereo.pan.value=side
      volume.connect(stereo).connect(bus)
    }else volume.connect(bus)
    const time=at/1000
    if(length){
      volume.gain.setValueAtTime(0,time)
      volume.gain.linearRampToValueAtTime(gain,time+.003)
      volume.gain.setValueAtTime(gain,time+length*.68)
      volume.gain.linearRampToValueAtTime(0,time+length)
    }else volume.gain.value=gain
    live.add(source)
    source.onended=()=>live.delete(source)
    source.start(time,offset)
    if(length)source.stop(time+length)
  }
  function tap(at,level,side=0,rate=1){
    previous=(previous+1+Math.floor(random()*3))%4
    sound('tile-'+(previous+1),at,level,side,rate*(.77+.16*random()),attacks[previous])
  }
  function slide(at,level,length,side=0){
    const rate=.76+.23*random()
    const room=clip(ctx,'shuffle').duration-length*rate
    sound('shuffle',at,level,side,rate,random()*room,length)
  }
  // One impulse per group of contacts reported by Cannon. Short overlapping
  // scrapes follow the motion instead of looping under a still table.
  function impact(energy,now=ctx.currentTime*1000){
    if(now-last<42)return
    last=now
    const strength=.13+.87*Math.min(1,Math.max(0,energy))
    const side=random()-.5,elapsed=now-stackStart
    if(elapsed>=720&&elapsed<1480){
      // Lower row onto felt, then the sharper top row onto tile.
      const rate=elapsed<1140?.84:1.06
      tap(now,.94*strength,side,rate)
      tap(now+16,.67*strength,-side,rate)
      slide(now,.55*strength,.104,side)
    }else{
      slide(now,.82*strength,.11+random()*.06,side)
      if(energy>.44)tap(now,.50*strength,side,.93)
    }
  }
  function play(type,{seat=0,steps,duration,count=2}={},now=ctx.currentTime*1000){
    const side=pan[seat],level=distance[seat]
    switch(type){
      case 'stack':
        stackStart=now
        slide(now+40,.66,.39,-.28)
        slide(now+210,.57,.38,.28)
        break
      case 'dice': {
        // The recorded roll contains impacts and diminishing bounces.
        // Place its first contact at the end of the airborne arc.
        const land=now+duration*.6
        sound('dice',land,count===1?.70:1.03,count>2?-.26:side*.35,duration===900?.96:.88,0,count===1?.16:0)
        if(count>2)sound('dice',land+24,.75,.26,1.07)
        break
      }
      case 'deal': {
        const {start,interval,flight,settle,stagger}=deliveryTiming
        slide(now+75,.6,.32)
        tap(now+387,.78,side,.88)
        steps.forEach(({seat,tiles},i)=>{
          const lift=now+start+i*interval,level=distance[seat],side=pan[seat]
          // A packet leaves the wall together. Individual tiles land in
          // succession, including the dealer's two jumps and single draws.
          slide(lift,.47*level,tiles.length===4?.117:.066,side)
          tap(lift,.56*level,side,1.06)
          tiles.forEach((_,j)=>tap(lift+flight+j*stagger,(j?.70:1.03)*level,side,.94+.027*j))
        })
        const sort=now+duration-settle
        slide(sort,.77,.36,.17)
        slide(sort+121,.55,.28,-.28)
        for(let i=0;i<5;i++)tap(now+duration-76+17*i,.78,-.40+.20*i,.88)
        break
      }
      case 'swap':
        slide(now,.62,.22)
        for(let i=0;i<3;i++)tap(now+duration-66+i*31,.8,.15-i*.15)
        break
      case 'pong':
      case 'kong': {
        const n=type==='kong'?4:3
        slide(now,.34*level,.106,side)
        for(let i=0;i<n;i++)tap(now+duration-9-(n-1-i)*31,(i===n-1?1.06:.61)*level,side,n===4?.87:.98)
        break
      }
      case 'drop':
        tap(now,.99*level,side,.9)
        slide(now+9,.29*level,.065,side)
        break
      case 'draw':
        slide(now,.46*level,.093,side)
        tap(now+32,.67*level,side)
        break
      case 'pick':
        tap(now,.48,side,1.09)
    }
  }
  function stop(){
    bus.disconnect()
    felt.disconnect()
    for(const source of live)source.stop()
    live.clear()
  }
  return {impact,play,stop}
}
