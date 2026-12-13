import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {createServer,request} from 'node:http'
import {connect} from 'node:net'
import {randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtemp,writeFile,unlink,rmdir} from 'node:fs/promises'
import {WebSocket} from 'ws'
import {createHost} from './host.js'
import {createGame} from './online-game.js'
import {delta,applyDelta} from './wire.js'

// Real HTTP upgrades, WebSocket frames and independent clients. Using local
// IPC lets these checks run even when the machine blocks TCP loopback.
const endpoint=()=>join(process.platform==='win32'?'\\\\.\\pipe\\':tmpdir(),'mahjong-'+randomUUID())
const event=(emitter,name)=>once(emitter,name,{signal:AbortSignal.timeout(5000)})
const listen=async(server,path)=>{
  const promise=event(server,'listening')
  server.listen(path)
  await promise
}
const json=value=>JSON.parse(JSON.stringify(value))

// Exercise the upgrade path used by a reverse proxy with a different public
// host and scheme. Both the direct and proxied connection reach one host.
function makeProxy(upstream){
  const proxy=createServer()
  proxy.on('upgrade',(req,client,head)=>{
    const requestHeaders={...req.headers,'x-forwarded-host':req.headers.host,'x-forwarded-proto':'https'}
    const outgoing=request({socketPath:upstream,path:req.url,headers:requestHeaders,agent:false})
    outgoing.on('error',()=>client.destroy())
    outgoing.on('upgrade',(response,socket,extra)=>{
      const lines=Object.entries(response.headers).map(([key,value])=>key+': '+value)
      client.write(['HTTP/1.1 101 Switching Protocols',...lines,'',''].join('\r\n'))
      if(extra.length)client.write(extra)
      if(head.length)socket.write(head)
      socket.on('error',()=>client.destroy())
      client.on('error',()=>socket.destroy())
      client.on('close',()=>socket.destroy())
      socket.on('close',()=>client.destroy())
      client.pipe(socket).pipe(client)
    })
    outgoing.end()
  })
  return proxy
}

async function room(t,count){
  t.mock.timers.enable({apis:['setTimeout','setInterval','Date'],now:1000})
  const root=await mkdtemp(join(tmpdir(),'two-suits-'))
  const paths=[join(root,'index.html'),join(root,'sw.js')]
  await writeFile(paths[0],'<meta name="table-version" content="aa55">')
  await writeFile(paths[1],'// fixture')
  const direct=endpoint(),gateway=endpoint(),proxy=makeProxy(direct)
  const clients=[],connections=new Set()
  let game
  const host=await createHost({root,awayMs:90000,makeGame(options){
    // Stable seating and a reproducible opening. The four-player fixture
    // deals a seven of dots both a winning seat and a pong seat can claim.
    const rolls=[5,4,3,2]
    let seed=25
    const random=n=>rolls.shift()??Math.floor(((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)*n)
    game=createGame({...options,random})
    return game
  }})
  t.after(async()=>{
    for(const socket of connections)socket.terminate()
    proxy.close()
    host.stop()
    await Promise.all(paths.map(path=>unlink(path)))
    await rmdir(root)
  })
  await listen(host.server,direct)
  await listen(proxy,gateway)
  const stats={up:0,down:0,poseBytes:0,patchBytes:0,fullEquivalent:0,patches:0}
  async function open(i,{viaProxy=i%2===1,resume=null,deny,version=host.version}={}){
    const url=viaProxy?'ws://table.example/room':'ws://lan.local/room'
    const ws=new WebSocket(url,{createConnection:()=>connect(viaProxy?gateway:direct)})
    connections.add(ws)
    const peer={ws,received:[],send(msg){
      const payload=JSON.stringify(msg)
      if(msg[0]!=='ping')stats.up+=Buffer.byteLength(payload)
      ws.send(payload)
    },act(op,arg,epoch=peer.epoch){
      peer.send(['act',epoch,op,arg])
    },async flush(){
      const ack=event(ws,'ack')
      peer.send(['ping'])
      await ack
    }}
    ws.on('message',raw=>{
      const [kind,a,b,...rest]=JSON.parse(raw.toString())
      if(kind==='pong'){ws.emit('ack');return}
      stats.down+=raw.length
      if(kind==='positions')stats.poseBytes+=raw.length
      peer.received.push([kind,a,b,...rest])
      if(kind==='welcome')peer.key=a
      if(kind==='peers')peer.online=b
      if(kind==='state'||kind==='patch'){
        peer.epoch=a
        peer.view=kind==='state'?b:applyDelta(peer.view,b)
        if(kind==='patch'){
          stats.patches++
          stats.patchBytes+=raw.length
          stats.fullEquivalent+=Buffer.byteLength(JSON.stringify(['state',a,peer.view]))
        }
      }
    })
    await event(ws,'open')
    peer.send(['join',host.invite,resume,i%4,version])
    if(deny){
      await event(ws,'close')
      assert.equal(peer.received[0][0],'deny')
      assert.match(peer.received[0][1],deny)
      return
    }
    await peer.flush()
    assert.ok(peer.key)
    clients[i]=peer
    return peer
  }
  // Each sender's ping follows its commands in the same TCP/IPC stream.
  // A second fence waits for cross-client broadcasts on slower proxy paths.
  async function sync(ms=0){
    if(ms)t.mock.timers.tick(ms)
    const active=clients.filter(c=>c.ws.readyState===WebSocket.OPEN)
    for(let i=0;i<2;i++)await Promise.all(active.map(c=>c.flush()))
    if(game)for(const [index,c] of clients.entries()){
      if(c.ws.readyState===WebSocket.OPEN&&c.view.phase!=='lobby'){
        assert.deepEqual(c.view,json(game.view(index)),'seat '+index+' patch diverged')
      }
    }
    return clients[0].view
  }
  for(let i=0;i<count;i++)await open(i)
  const lobby=await sync()
  assert.deepEqual(lobby.roles,Array.from({length:count},(_,i)=>i))
  assert.ok(clients.every(c=>c.online.length===count&&c.view.phase==='lobby'))
  return {open,clients,sync,stats,positions:()=>Buffer.from(game.positions())}
}

const choose=d=>{
  for(const suit of ['p','s']){
    const tiles=d.hands[0].filter(i=>d.faces[i][1]===suit)
    if(tiles.length>=3)return tiles.slice(0,3)
  }
  assert.fail('no same-suit packet')
}

test('增量能复原删键、空值、数组缩短和追加，保留上次视图',()=>{
  const before={a:[1,2,3],b:{c:4},d:[],wall:[1,2,3],gone:true}
  const next={a:[1,3],b:{c:null},d:[{a:1}],wall:[2,3],newKey:null}
  const old=json(before)
  assert.deepEqual(applyDelta(before,json(delta(before,next))),next)
  assert.deepEqual(before,old)
  assert.equal(delta(next,json(next)),undefined)
})

for(const count of [1,2,3,4])test(count+' 人从直连或代理进入一桌，按实际收发的消息走完一手',async t=>{
  const {clients,sync,stats}=await room(t,count)
  const owner=clients[0]
  owner.act('start',[1,true])
  await sync()
  assert.equal(owner.view.bots.length,4-count)
  let washed=false
  for(let step=0;step<300&&owner.view.phase!=='over';step++){
    let busy=false
    for(const c of clients){
      const {can,d,suggested,claims}=c.view
      assert.equal(c.view.history.length,0)
      assert.equal(c.view.shows,undefined)
      if(d){
        assert.equal(d.transfers,undefined)
        assert.equal(d.points,undefined)
        for(const i of d.wall)assert.equal(d.faces[i],undefined)
        for(const hand of d.hands.slice(1)){
          for(const i of hand)if(!d.winTiles.includes(i)&&d.pendingKong?.tile!==i)assert.equal(d.faces[i],undefined)
        }
      }
      if(can.includes('seat'))c.act('seat')
      else if(can.includes('ok')){
        for(let f=0;f<2;f++)c.act('release',f)
        c.act('ok')
        washed=true
      }else if(can.includes('roll'))c.act('roll')
      else if(can.includes('swap'))c.act('swap',choose(d))
      else if(can.includes('claim'))c.act('claim',claims.includes('胡')?'胡':'过')
      else if(can.includes('win'))c.act('win')
      else if(can.includes('discard'))c.act('discard',suggested??d.drawn??d.hands[0][0])
      else continue
      busy=true
    }
    await sync(busy?0:5000)
    if(!washed&&owner.view.phase==='washing'){
      // Two fingertips, twelve reports per second each, for three seconds.
      // Advance the clock between batches so corrections are counted too.
      for(let j=0;j<36;j++){
        for(const c of clients)for(let f=0;f<2;f++)c.act('rub',[(j%9-4)*.5,f*2-1,f])
        await sync()
        t.mock.timers.tick(84)
      }
    }
  }
  assert.ok(washed)
  assert.equal(owner.view.phase,'over')
  const streams=clients.map(c=>c.view.history[0])
  assert.ok(streams.every(h=>h.points.reduce((s,n)=>s+n)===0))
  assert.ok(clients.every(c=>!c.received.some(m=>m[0]==='error')))
  if(count>1){
    assert.ok(clients.every(c=>c.received.some(([kind])=>kind==='rub')))
    assert.ok(clients.every(c=>c.received.some(([kind])=>kind==='release')))
  }
  assert.ok(stats.poseBytes>0&&stats.patches>0&&stats.patchBytes<stats.fullEquivalent)
  t.diagnostic('JSON bytes before WS/TLS headers (no test pings, media or assets): '+JSON.stringify(stats))
  for(const c of clients)c.act('done')
  await sync()
  assert.ok(clients.every(c=>c.view.phase==='lobby'))
})

test('搓牌两指断线抬手，重连先发整桌状态和即时坐标，收墩后不再校正',async t=>{
  const {clients,sync,open,positions}=await room(t,4)
  const [owner,second]=clients
  const frames=c=>c.received.filter(([kind])=>kind==='positions')
  owner.act('start',[1,false])
  await sync()
  for(const c of clients){c.act('seat');await c.flush()}
  await sync(3400)
  assert.equal(owner.view.phase,'washing')
  const before=frames(owner).length
  for(const f of [0,1]){
    second.act('rub',[-1,f,f])
    second.act('rub',[2,f,f])
  }
  await sync()
  for(let n=0;n<12;n++)await sync(100)
  const packets=frames(owner)
  assert.equal(packets.length,before+1)
  assert.equal(packets.at(-1)[2],false)
  assert.equal(Buffer.from(packets.at(-1)[1],'base64').length,288)
  for(const c of clients)assert.deepEqual(frames(c),packets)
  const released=()=>owner.received.filter(([kind])=>kind==='release').map(([,seat,id])=>[seat,id])
  const lifted=[[second.view.origin,0],[second.view.origin,1]]
  const closed=event(second.ws,'close')
  second.ws.close()
  await closed
  await sync()
  assert.deepEqual(released(),lifted)
  const resumed=await open(1,{resume:second.key,viaProxy:false})
  const first=frames(resumed)
  assert.equal(first.length,1)
  assert.equal(first[0][2],true)
  assert.deepEqual(Buffer.from(first[0][1],'base64'),positions())
  assert.ok(resumed.received.findIndex(([kind])=>kind==='state')<resumed.received.indexOf(first[0]))
  resumed.act('rub',[0,1,0])
  await sync()
  await open(1,{resume:second.key,viaProxy:true})
  await sync()
  assert.deepEqual(released(),[...lifted,...lifted])
  for(const c of clients)c.act('ok')
  await sync()
  assert.equal(owner.view.phase,'stacking')
  const atStack=frames(owner).length
  await sync(3000)
  assert.equal(frames(owner).length,atStack)
})

test('先碰后胡仍归胡家，跨代理重连不重投，重复旧指令不能重复出牌',async t=>{
  const {clients,sync,open}=await room(t,4)
  const [owner,hu,pong,other]=clients
  await open(4,{deny:/坐满/})
  await open(4,{deny:/更新/,version:'old'})
  other.act('start',[1,false])
  await sync()
  assert.match(other.received.find(m=>m[0]==='error')[1],/房主/)
  owner.act('start',[1,false])
  await sync()
  // This fixture assigns the dice in the order the commands arrive.
  for(const c of clients){c.act('seat');await c.flush()}
  await sync(3400)
  assert.equal(owner.view.phase,'washing')
  for(const c of clients)c.act('ok')
  await sync()
  await sync(1480)
  assert.equal(owner.view.phase,'roll')
  owner.act('roll')
  await sync()
  await sync(2230)
  await sync(5000)
  const tile=owner.view.d.hands[0].find(i=>owner.view.d.faces[i]==='7p')
  assert.ok(tile)
  owner.act('discard',tile)
  owner.act('discard',tile)
  await sync()
  assert.match(owner.received.find(m=>m[0]==='error')[1],/推进/)
  assert.deepEqual(owner.view.d.rivers[0],[tile])
  await sync(350)
  assert.ok(pong.view.claims.includes('碰'))
  assert.ok(hu.view.claims.includes('胡'))
  const prompt=hu.epoch
  pong.act('claim','碰')
  await sync()
  assert.equal(hu.epoch,prompt)
  assert.deepEqual(pong.view.claims,[])
  const closed=event(pong.ws,'close')
  pong.ws.close()
  await closed
  const resumed=await open(2,{resume:pong.key,viaProxy:true})
  assert.equal(resumed.key,pong.key)
  assert.deepEqual(resumed.view,pong.view)
  assert.ok(!resumed.view.can.includes('claim'))
  await open(4,{deny:/已开始/})
  hu.act('claim','胡',prompt)
  await sync()
  assert.deepEqual(owner.view.d.winners,[1])
  assert.deepEqual(owner.view.d.meldsBySeat[2],[])
  assert.deepEqual(owner.view.d.rivers[0],[tile])
  assert.equal(owner.view.d.winTiles[1],tile)
  assert.equal(owner.view.history.length,0)
  assert.equal(owner.view.shows,undefined)
  for(const i of hu.view.d.hands[0])assert.equal(hu.view.d.faces[i],undefined)
})

test('只把语音信令发给目标，重连取代旧页，离线代打与回桌保留原座',async t=>{
  const {clients,open,sync}=await room(t,3)
  const [owner,second,third]=clients
  owner.send(['voice',1,{kind:'offer'}])
  await sync()
  assert.deepEqual(second.received.filter(m=>m[0]==='voice'),[['voice',0,{kind:'offer'}]])
  assert.equal(third.received.filter(m=>m[0]==='voice').length,0)
  const closed=event(second.ws,'close')
  const newer=await open(1,{resume:second.key,viaProxy:false})
  await closed
  assert.match(second.received.at(-1)[1],/另一页/)
  assert.equal(newer.view.me,1)
  owner.act('start',[1,true]);await sync()
  const left=event(newer.ws,'close')
  newer.ws.close();await left
  // Advance below the heartbeat period, allowing real pong frames to arrive.
  for(let n=0;n<8;n++)await sync(10000)
  await sync(9999)
  assert.deepEqual(owner.view.bots,[3])
  await sync(1)
  assert.deepEqual(owner.view.bots,[1,3])
  const back=await open(1,{resume:newer.key,viaProxy:true})
  await sync()
  assert.equal(back.view.roles[0],1)
  assert.ok(!back.view.can.includes('seat'))
  assert.deepEqual(owner.view.bots,[3])
})
