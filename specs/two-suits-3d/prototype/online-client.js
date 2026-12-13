import { applyDelta } from './wire.js'
import { createVoiceChat } from './voice-chat.js'

// Only a rejected JOIN may reload a page. Never interrupt a live hand.
// On a cached navigation, the worker can still be preparing a new release.
async function rejoinAfterUpdate(target){
  if(!/^[a-f0-9]{20}$/.test(target)||!navigator.serviceWorker?.controller)return
  const worker=navigator.serviceWorker
  const retry=async()=>{
    try{
      const html=await (await fetch('/index.html')).text()
      if(html.includes('name="table-version" content="'+target+'"'))location.reload()
    }catch{} // Keep the old complete release if the update cannot finish.
  }
  worker.addEventListener('controllerchange',retry,{once:true})
  await retry()
}

// Commands are bound to the current prompt. Never replay a tap from the previous
// state after reconnecting, even if an acknowledgement got lost.
export function connectTable({invite,role,version,render,status,notify,remote,enabled,presence}){
  let ws,epoch,view,retry,attempt=0,last=0,closed=false,resume,ready=false
  const key='mahjong:'+invite
  try{resume=sessionStorage.getItem(key)}catch{}
  const send=msg=>{
    if(ws?.readyState===1)ws.send(JSON.stringify(msg))
  }
  const voice=createVoiceChat({send:(to,data)=>send(['voice',to,data]),notify,enabled})
  const heartbeat=setInterval(()=>{
    if(!ws||closed)return
    if(Date.now()-last>21000)return reconnect()
    send(['ping'])
  },6000)
  function stop(){
    closed=true
    clearTimeout(retry)
    clearInterval(heartbeat)
    window.removeEventListener('online',reconnect)
    document.removeEventListener('visibilitychange',resumePage)
    voice.close()
    ws?.close()
  }
  function reconnect(){
    if(closed)return
    clearTimeout(retry)
    ws?.close()
    ws=null
    ready=false
    voice.close()
    status('连接中断，正在回到原座…')
    retry=setTimeout(open,Math.min(5500,350*2**attempt++)+Math.random()*250)
  }
  function resumePage(){
    if(!document.hidden&&Date.now()-last>21000)reconnect()
  }
  function open(){
    if(closed)return
    last=Date.now()
    const url=new URL('/room',location.href)
    url.protocol=location.protocol==='https:'?'wss:':'ws:'
    const socket=ws=new WebSocket(url)
    socket.onopen=()=>{if(ws===socket)send(['join',invite,resume,role,version])}
    socket.onclose=()=>{if(ws===socket)reconnect()}
    socket.onmessage=({data})=>{
      if(closed||ws!==socket)return
      last=Date.now()
      const [kind,a,b,c]=JSON.parse(data)
      switch(kind){
        case 'deny':
          stop()
          status(a,true)
          if(b)rejoinAfterUpdate(b)
          return
        case 'error':notify(a);return
        case 'welcome':
          resume=a
          try{sessionStorage.setItem(key,a)}catch{}
          return
        case 'peers':
          voice.peers(a,b,c)
          presence(b)
          return
        case 'voice':voice.signal(a,b);return
        case 'positions':remote(kind,Uint8Array.from(atob(a),c=>c.charCodeAt(0)),b);return
        case 'rub':case 'release':remote(kind,a,b);return
        case 'state':case 'patch':{
          const fresh=kind==='state'
          if(!ready&&!fresh)return
          const prev=view
          epoch=a
          view=fresh?b:applyDelta(view,b)
          ready=true
          attempt=0
          status('')
          render(view,fresh?null:prev)
        }
      }
    }
  }
  window.addEventListener('online',reconnect)
  document.addEventListener('visibilitychange',resumePage)
  status('正在连接好友桌…')
  open()
  const fingers=new Map()
  function act(op,arg){
    if(!ready||closed)return
    send(['act',epoch,op,arg])
  }
  function rub(id,point){
    let f=fingers.get(id)
    if(!point){
      if(f){
        if(f.pending)act('rub',f.pending)
        act('release',f.id)
        fingers.delete(id)
      }
      return
    }
    if(!f){
      f={id:[...fingers.values()].some(x=>x.id===0)?1:0,at:-Infinity}
      fingers.set(id,f)
    }
    const now=performance.now()
    f.pending=[...point.map(n=>Math.round(n*100)/100),f.id]
    // Render every sample locally. At most 12 transmitted points/s per finger.
    if(ready&&now-f.at>=84&&ws.bufferedAmount<4096){
      act('rub',f.pending)
      f.pending=null
      f.at=now
    }
  }
  return {act,rub,stop,toggleMic:()=>voice.toggle()}
}

// Keep stable tile identities for interpolation, without ever requiring
// another seat's concealed faces or full wall values.
export function hydrate(view,tiles){
  const s=view.d
  const tile=id=>id==null?null:tiles[id-1]
  for(const t of tiles)t.tile=s.faces[t.id]
  const group=list=>list.map(tile)
  const meldsBySeat=s.meldsBySeat.map(groups=>groups.map(({tiles,kind,from})=>{
    const meld=Object.assign(group(tiles),{kind,from})
    // The two central faces determine the whole quad for scoring. The
    // renderer still draws the outer copies face down.
    if(kind==='暗杠')meld[0].tile=meld[3].tile=meld[1].tile
    return meld
  }))
  return {...s,winds:view.winds,hands:s.hands.map(group),rivers:s.rivers.map(group),wall:group(s.wall),
    meldsBySeat,melds:meldsBySeat[0],drawn:tile(s.drawn),winTiles:group(s.winTiles),
    pendingKong:s.pendingKong?{tile:tile(s.pendingKong.tile)}:null,supplement:tile(s.supplement),
    feeling:view.phase==='feeling',physicalWall:s.physicalWall&&group(s.physicalWall),
    dealSteps:s.dealSteps?.map(({seat,tiles})=>({seat,tiles:group(tiles)}))}
}
