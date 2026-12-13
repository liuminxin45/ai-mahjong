import { randomBytes } from 'node:crypto'
import { WebSocketServer } from 'ws'
import { createGame } from './online-game.js'
import { delta } from './wire.js'

const send=(ws,message)=>{
  if(ws?.readyState!==1)return
  if(ws.bufferedAmount>128*1024)return ws.terminate() // resume with a fresh seat view
  ws.send(JSON.stringify(message))
}
const reject=(ws,reason,update)=>{send(ws,['deny',reason,update]);ws.close(1008)}
const key=()=>randomBytes(20).toString('base64url')

// One private table per process. Neither the join key nor a seat's resume key
// appears in HTTP requests. Game output is derived independently for each seat.
export function attachRoom(server,{invite,version,iceServers=[],awayMs=90000,makeGame=createGame}){
  const sockets=new WebSocketServer({server,path:'/room',maxPayload:32768,perMessageDeflate:false})
  const people=[]
  let game,serial=0
  const present=()=>people.flatMap((p,i)=>p.ws?[i]:[])
  function presence(){
    const online=present()
    people.forEach((p,i)=>send(p.ws,['peers',i,online,iceServers]))
  }
  function sync(p,full=false){
    if(!p.ws)return
    const i=people.indexOf(p)
    const view=game?game.view(i):{phase:'lobby',roles:people.map(x=>x.role),me:i,online:present()}
    // Freeze the last packet, even if game internals reuse nested collections.
    const next=JSON.parse(JSON.stringify(view))
    const patch=full?[next]:delta(p.last,next)
    if(patch===undefined)return
    // Other seats can answer the very same prompt concurrently. Only expire
    // this player's input when THEIR prompt changes (also on resume).
    if(full||next.phase==='lobby'||next.phase!==p.last?.phase||
      next.round!==p.last?.round||JSON.stringify(next.can)!==JSON.stringify(p.last?.can))p.epoch=++serial
    p.last=next
    send(p.ws,[full?'state':'patch',p.epoch,full?next:patch])
  }
  function change(){people.forEach(p=>sync(p))}
  function leave(p){
    clearTimeout(p.timer)
    people.splice(people.indexOf(p),1)
    presence()
    change()
  }
  function endIfReady(){
    if(!game||!people.some(p=>p.done)||people.some(p=>p.ws&&!p.done))return
    game.stop()
    game=null
    for(const p of [...people]){
      p.done=p.away=false
      if(!p.ws)leave(p)
    }
    change()
  }
  function updateBots(){
    if(!game||!present().length)return
    people.forEach((p,i)=>game.setAway(i,p.away))
  }
  function liftFingers(p){
    if(!p.last?.can?.includes('release'))return
    for(const id of [0,1])action(p,[p.epoch,'release',id])
  }
  function detach(p){
    liftFingers(p)
    p.ws=null
    p.last=null
    presence()
    if(!game)change()
    endIfReady()
    if(!people.includes(p))return
    p.timer=setTimeout(()=>{
      if(!game)return leave(p)
      p.away=true
      updateBots()
    },game?awayMs:20000)
  }
  function join(ws,[code,resume,role,build]){
    if(code!==invite)return reject(ws,'邀请已失效，请向房主索取这次开桌的链接')
    if(build!==version)return reject(ws,'牌桌已更新，正在校验新版本。若未自动入桌，请刷新重试',version)
    let p=people.find(x=>x.key===resume)
    if(!p){
      if(game||people.length>=4)return reject(ws,game?'对局已开始，请用之前的浏览器页面重连':'牌桌已坐满')
      const free=[0,1,2,3].filter(id=>!people.some(x=>x.role===id))
      p={role:free.includes(role)?role:free[0],key:key(),away:false}
      people.push(p)
    }
    clearTimeout(p.timer)
    if(p.ws){liftFingers(p);reject(p.ws,'本座位已在另一页连接')}
    ws.player=p
    p.ws=ws
    p.away=false
    p.last=null
    send(ws,['welcome',p.key])
    updateBots()
    presence()
    sync(p,true)
    const pose=game?.positions()
    if(pose)send(ws,['positions',Buffer.from(pose).toString('base64'),true])
    if(!game)change()
  }
  function action(p,[epoch,op,arg]){
    if(epoch!==p.epoch)throw Error('牌局已推进，请按当前桌面操作')
    const index=people.indexOf(p)
    if(!game){
      if(op==='role'&&[0,1,2,3].includes(arg)&&!people.some(x=>x!==p&&x.role===arg)){
        p.role=arg
      }else if(op==='start'&&!index){
        if(people.some(x=>!x.ws))throw Error('有朋友正在重连，请稍候')
        if(!Array.isArray(arg)||![1,4,8].includes(arg[0])||typeof arg[1]!=='boolean')throw Error('开桌设置有误')
        game=makeGame({players:people.map(x=>x.role),rounds:arg[0],exchangeEnabled:arg[1],change})
      }else throw Error('角色已被选择或需要房主操作')
      change()
      return
    }
    if(op==='done'&&p.last.phase==='over'&&p.last.round===p.last.rounds){
      p.done=true
      endIfReady()
      return
    }
    if(op==='rub'||op==='release'){
      if(p.last.phase!=='washing')return
      const origin=p.last.origin
      if(op==='rub'){
        if(!Array.isArray(arg)||arg.length!==3||!arg.every(Number.isFinite)||![0,1].includes(arg[2]))return
        if(Math.abs(arg[0])>8||Math.abs(arg[1])>6)return
      }else if(![0,1].includes(arg))return
      game.act(index,[op,arg])
      for(const peer of people)if(peer!==p&&(op==='release'||peer.ws?.bufferedAmount<4096))send(peer.ws,[op,origin,arg])
      return
    }
    game.act(index,[op,arg])
  }
  sockets.on('connection',ws=>{
    ws.alive=true
    ws.on('pong',()=>{ws.alive=true})
    ws.on('error',()=>ws.terminate())
    ws.on('close',()=>{if(ws.player?.ws===ws)detach(ws.player)})
    ws.on('message',(raw,binary)=>{
      let msg
      try{msg=JSON.parse(raw.toString())}catch{return ws.close(1003)}
      if(binary||!Array.isArray(msg))return ws.close(1003)
      const [type,...args]=msg
      const p=ws.player
      if(!p)return type==='join'?join(ws,args):reject(ws,'请从邀请链接加入')
      if(p.ws!==ws)return
      if(type==='ping')return send(ws,['pong'])
      if(type==='voice'){
        const [to,data]=args
        if(Number.isInteger(to)&&people[to]&&people[to]!==p)send(people[to].ws,['voice',people.indexOf(p),data])
        return
      }
      if(type!=='act')return
      try{action(p,args)}catch(e){
        if(args[1]==='rub'||args[1]==='release')return
        send(ws,['error',e.message])
        sync(p,true)
      }
    })
  })
  const correct=setInterval(()=>{
    if(!people.some(p=>p.ws&&p.last?.phase==='washing'))return
    const pose=game?.positions()
    if(!pose)return
    const message=['positions',Buffer.from(pose).toString('base64'),false]
    for(const p of people)if(p.ws?.bufferedAmount<4096)send(p.ws,message)
  },1200)
  const heartbeat=setInterval(()=>{
    for(const ws of sockets.clients){
      if(!ws.alive||!ws.player)ws.terminate()
      else{ws.alive=false;ws.ping()}
    }
  },15000)
  return ()=>{
    clearInterval(correct)
    clearInterval(heartbeat)
    game?.stop()
    for(const p of people){clearTimeout(p.timer);p.ws=null}
    for(const ws of sockets.clients)ws.terminate()
    sockets.close()
  }
}
