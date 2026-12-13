import bank from './voice-bank.json'

// Decode each short recording once. Schedule on the audio clock so a rapid
// claim (or a second winner) cannot overwrite the preceding tile name.
export function createCaller(getAudio,onError){
  const buffers=new Map(), playing=new Set()
  let enabled=true, epoch=0, line=Promise.resolve(), end=0
  function stop(){
    epoch++;end=0;line=Promise.resolve()
    for(const {node} of playing)node.stop()
    playing.clear()
  }
  function say(actor,seat,key){
    if(!enabled||document.hidden)return
    const ctx=getAudio()
    if(!ctx)return
    const text=bank[actor][key], id=actor+'/'+key, issued=epoch
    if(!buffers.has(id)){
      const bytes=Uint8Array.from(atob(text),c=>c.charCodeAt(0))
      buffers.set(id,ctx.decodeAudioData(bytes.buffer))
    }
    line=line.then(async()=>{
      const buffer=await buffers.get(id)
      if(epoch!==issued||document.hidden)return
      const node=ctx.createBufferSource()
      node.buffer=buffer
      const level=ctx.createGain()
      level.gain.value=.72
      node.connect(level);level.connect(ctx.destination)
      const start=Math.max(ctx.currentTime,end)
      end=start+buffer.duration+.012
      const entry={node,seat,start:start+.025,end:end-.075}
      playing.add(entry)
      node.onended=()=>{playing.delete(entry);node.disconnect();level.disconnect()}
      node.start(start)
    }).catch(()=>{buffers.delete(id);onError()})
  }
  function speaker(){
    for(const {node,seat,start,end} of playing){
      const t=node.context.currentTime
      if(t>=start&&t<end)return seat
    }
    return -1
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
  return {say,speaker,stop,toggle(){enabled=!enabled;if(!enabled)stop();return enabled}}
}

// Two quiet low double-beats tighten into the reveal. Cue the high pair at
// the same point as the glint on the rim, or on release after a manual hold.
export function suspense(ctx,seconds){
  const bus=ctx.createGain()
  bus.connect(ctx.destination)
  function note(t,hz,to,len,volume,wave='sine'){
    const tone=ctx.createOscillator(),gain=ctx.createGain()
    tone.type=wave
    tone.frequency.setValueAtTime(hz,t)
    tone.frequency.exponentialRampToValueAtTime(to,t+len)
    gain.gain.setValueAtTime(.0001,t)
    gain.gain.exponentialRampToValueAtTime(volume,t+.012)
    gain.gain.exponentialRampToValueAtTime(.0001,t+len)
    tone.connect(gain);gain.connect(bus)
    tone.start(t);tone.stop(t+len+.01)
  }
  const now=ctx.currentTime
  for(const beat of [.059,.402]){
    note(now+beat*seconds,148,60,.17,.117,'triangle')
    note(now+(beat+.087)*seconds,188,78,.12,.063)
  }
  let bright=false
  function glint(){
    if(bright)return
    bright=true
    const t=ctx.currentTime
    note(t,986,994,.26,.044)
    note(t+.041,1479,1490,.26,.027)
  }
  const timer=setTimeout(glint,seconds*660)
  return {hold(){clearTimeout(timer)},glint,stop(){
    clearTimeout(timer)
    bus.gain.setTargetAtTime(.0001,ctx.currentTime,.009)
    setTimeout(()=>bus.disconnect(),75)
  }}
}
