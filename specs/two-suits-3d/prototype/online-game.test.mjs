import test from 'node:test'
import assert from 'node:assert/strict'
import {TILES,parseHand} from '../../../src/engine/index.ts'
import {createGame} from './online-game.js'
import {createWash} from './wash.js'
import {opening,exchange,exchangeSuits} from './deal.js'

const seats=[0,1,2,3]
const ordered=xs=>xs.slice().sort((a,b)=>a-b)
const choose=hand=>hand.filter(t=>t.tile[1]===exchangeSuits(hand)[0]).slice(-3)
const packet=d=>choose(d.hands[0].map(id=>({id,tile:d.faces[id]}))).map(t=>t.id)
const seeded=seed=>n=>Math.floor(((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)*n)

// Rig the entropy supply, never the game state. All four humans confirm the
// initial physical layout immediately. Their cards still come from that wall.
function deck(hands,{draws=[],tail=null}={}){
  const tiles=Array.from({length:72},(_,i)=>({id:i+1,tile:TILES[i%18]}))
  const {wall}=createWash(tiles,null,0,{bots:[]}).stack(0)
  const d=opening(undefined,{physicalWall:wall,red:1,blue:1,exchangeEnabled:false})
  const pool=TILES.flatMap(tile=>Array(4).fill(tile))
  const spare=pool.slice()
  const layout=new Map()
  function put(t,code){
    const i=spare.indexOf(code)
    assert.ok(i>=0,code)
    spare.splice(i,1)
    layout.set(t.id,code)
  }
  hands.forEach((codes,s)=>{
    const dealt=d.dealSteps.filter(step=>step.seat===s).flatMap(step=>step.tiles)
    if(codes)parseHand(codes).forEach((code,i)=>put(dealt[i],code))
  })
  draws.forEach((code,i)=>{if(code)put(d.wall[i],code)})
  if(tail)put(d.wall.at(-1),tail)
  const indexes=tiles.map(t=>{
    const i=pool.indexOf(layout.get(t.id)??spare.shift())
    pool.splice(i,1)
    return i
  })
  const numbers=[5,4,3,2,...indexes,0,0]
  const spareRandom=seeded(115)
  return n=>numbers.shift()??spareRandom(n)
}
function start(t,options={}){
  t.mock.timers.enable({apis:['Date','setTimeout','setInterval'],now:1000})
  const game=createGame({players:seats,rounds:1,exchangeEnabled:false,random:seeded(12),...options})
  t.after(game.stop)
  return {...game,tick:ms=>t.mock.timers.tick(ms)}
}
function deal(t,hands,rest={}){
  const game=start(t,{random:deck(hands,rest),rounds:2})
  const {act,view,tick}=game
  for(const s of seats)act(s,['seat'])
  tick(3400)
  for(const s of seats)act(s,['ok'])
  tick(1480)
  act(0,['roll'])
  tick(2230)
  assert.equal(view(0).phase,'dealing')
  tick(5000)
  assert.equal(view(0).phase,'turn')
  return game
}

function checkView(v){
  const {d}=v
  if(!d)return
  const ids=[...d.hands.flat(),...d.rivers.flat(),...d.wall,...d.meldsBySeat.flat().flatMap(m=>m.tiles)]
  assert.deepEqual(ordered(ids),Array.from({length:72},(_,i)=>i+1))
  const allowed=new Set([...d.rivers.flat(),...d.winTiles.filter(Boolean)])
  for(const {kind,tiles} of d.meldsBySeat.flat()){
    for(const i of kind==='暗杠'?tiles.slice(1,3):tiles)allowed.add(i)
  }
  if(!d.winners.includes(0))for(const i of d.hands[0])allowed.add(i)
  if(d.pendingKong)allowed.add(d.pendingKong.tile)
  assert.deepEqual(ordered(Object.keys(d.faces).map(Number)),ordered([...allowed]))
  assert.ok(Object.values(d.faces).every(code=>TILES.includes(code)))
  if(v.phase!=='dealing')assert.ok(!d.physicalWall&&!d.dealSteps)
  if(v.phase!=='over')assert.ok(!v.shows&&!d.points&&!d.transfers&&!d.pendingKong?.rain)
  if(!v.can.includes('discard'))assert.equal(v.suggested,null)
  if(!v.can.includes('win'))assert.equal(v.winKind,null)
}

// Drive the public protocol exclusively. A human may always decline a win.
function complete(game,humans=4,win=true){
  const {act,view,tick}=game
  for(let i=0;i<500;i++){
    if(view(0).phase==='over')return view(0)
    let moved=false
    for(let player=0;player<humans;player++){
      const v=view(player)
      checkView(v)
      const {can,d}=v
      if(can.includes('seat'))act(player,['seat'])
      else if(can.includes('ok'))act(player,['ok'])
      else if(can.includes('roll'))act(player,['roll'])
      else if(can.includes('swap'))act(player,['swap',packet(d)])
      else if(can.includes('claim'))act(player,['claim',win&&v.claims.includes('胡')?'胡':'过'])
      else if(win&&can.includes('win'))act(player,['win'])
      else if(can.includes('discard'))act(player,['discard',win&&v.suggested||d.drawn||d.hands[0][0]])
      else continue
      moved=true
      break
    }
    if(!moved)tick(6000)
  }
  assert.fail('手牌没有正常收局')
}
function passOthers({act,view}){
  for(const i of seats)if(view(i).can.includes('claim'))act(i,['claim','过'])
}

test('四席交换整批验证，错误不改牌，教学与自定义机器人选择兼容',()=>{
  const d=opening(()=>.43,{red:4,blue:5})
  const packets=d.hands.map(choose)
  const before=structuredClone(d)
  assert.throws(()=>exchange(d,4,[...packets.slice(0,3),packets[0]]))
  assert.deepEqual(d,before)
  assert.deepEqual(exchange(d,4,packets).sent,packets)
  assert.deepEqual(exchange(before,4,choose(before.hands[0]),choose).sent,packets)
})

test('只同点重掷，身份随座次旋转，搓牌确认、开墙和私下换三张',t=>{
  let updates=0
  const rolls=[5,5,2,0,2,0],random=seeded(260)
  const g=start(t,{exchangeEnabled:true,random:n=>rolls.shift()??random(n),change:()=>updates++})
  const {view,act,tick}=g
  assert.equal(g.positions(),null)
  for(const i of seats)act(i,['seat'])
  tick(3399)
  assert.equal(view(0).phase,'ranking')
  tick(1)
  assert.deepEqual(view(2).can,[])
  assert.throws(()=>act(2,['seat']))
  act(1,['seat']);act(0,['seat'])
  tick(3400)
  assert.deepEqual(view(1).winds,['东','南','西','北'])
  assert.deepEqual(view(0).roles,[0,2,3,1])
  assert.equal(view(1).origin,3)
  assert.equal(view(1).dealer,0)
  const count=updates
  const initial=g.positions()
  assert.equal(initial.byteLength,288)
  initial.fill(0)
  assert.notDeepEqual(initial,g.positions())
  const untouched=g.positions()
  for(let f=0;f<2;f++){
    act(1,['rub',[-1,0,f]])
    act(1,['rub',[2,0,f]])
    act(1,['release',f])
  }
  tick(100)
  assert.notDeepEqual(g.positions(),untouched)
  assert.equal(updates,count)
  assert.throws(()=>act(1,['rub',[NaN,2,1]]))
  assert.throws(()=>act(0,['rub',[0,0,2]]))
  for(const i of [1,2,3])act(i,['ok'])
  assert.equal(view(0).phase,'washing')
  assert.throws(()=>act(1,['rub',[0,0,0]]))
  act(0,['ok'])
  assert.equal(g.positions(),null)
  const wall=view(1).wall
  assert.equal(new Set(wall).size,72)
  assert.deepEqual(wall.slice(0,18),view(0).wall.slice(-18))
  tick(1480)
  assert.throws(()=>act(0,['roll']))
  act(1,['roll'])
  assert.throws(()=>act(1,['roll']))
  tick(2230)
  const first=view(1).d
  assert.deepEqual(first.physicalWall,wall)
  assert.equal(first.dealSteps.flatMap(step=>step.tiles).length,53)
  assert.deepEqual(first.hands.map(hand=>hand.length),[14,13,13,13])
  assert.equal(first.dealSteps[0].seat,0)
  for(const i of seats)checkView(view(i))
  tick(5000)
  const v=seats.map(view)
  const packets=v.map(({d})=>packet(d))
  assert.throws(()=>act(0,['swap',packets[1]]))
  assert.throws(()=>act(0,['swap',Array(3).fill(packets[0][0])]))
  for(const i of [0,3,1])act(i,['swap',packets[i]])
  assert.throws(()=>act(0,['swap',packets[0]]))
  assert.deepEqual(view(2).d,v[2].d)
  act(2,['swap',packets[2]])
  for(const i of seats){
    const current=view(i)
    assert.equal(current.phase,'swapping')
    assert.deepEqual(current.sent,packets[i])
    const from=current.order[Math.ceil(first.red/2)]
    assert.deepEqual(current.received,packets[from])
    assert.ok(current.received.every(x=>current.d.hands[0].includes(x)))
    checkView(current)
  }
})

test('三家同时有选择，按座次多响优先于碰，等待阶段不透票也不偷摸',t=>{
  const g=deal(t,['9p','99p','78p12345678911s','78p12345678922s'])
  const {act,view,tick}=g
  const before=view(0).d
  assert.throws(()=>act(0,['discard',before.hands[1][0]]))
  assert.throws(()=>act(0,['discard',null]))
  assert.throws(()=>act(0,['discard',String(before.hands[0][0])]))
  assert.deepEqual(view(0).d,before)
  assert.throws(()=>act(1,['discard',before.hands[1][0]]))
  const last=before.hands[0].find(i=>before.faces[i]==='9p')
  act(0,['discard',last]);tick(350)
  const waiting=view(2)
  assert.ok(view(1).claims.includes('碰'))
  act(1,['claim','碰']);act(3,['claim','胡'])
  assert.throws(()=>act(3,['claim','过']))
  assert.throws(()=>act(2,['claim','杠']))
  tick(10000)
  assert.deepEqual(view(2),waiting)
  assert.deepEqual(view(0).d.wall,before.wall)
  act(2,['claim','胡'])
  assert.deepEqual(view(0).d.winners,[2,3])
  assert.deepEqual(view(0).d.winTiles,[null,null,last,last])
  for(const i of seats)checkView(view(i))
  assert.deepEqual(view(2).d.meldsBySeat[3],[])
  const bill=complete(g,4,false)
  assert.equal(bill.history[0].nextDealer,0)
  assert.deepEqual(bill.shows.map(s=>s.seat),[2,3])
  assert.deepEqual(view(2).history[0].winners,[0,1])
  assert.equal(view(2).history[0].transfers[0].from,2)
  assert.equal(view(2).history[0].transfers[0].to,0)
  const snapshot=view(0)
  snapshot.history[0].points.fill(0);snapshot.shows[0].payments[0].items.push('改动')
  assert.deepEqual(view(0),bill)
  for(const i of [2,0,1])act(i,['next'])
  assert.throws(()=>act(0,['next']))
  assert.equal(view(0).phase,'over')
  act(3,['next'])
  assert.equal(view(0).phase,'washing')
  assert.equal(view(0).round,2)
  assert.deepEqual(view(0).history,bill.history)
  assert.equal(view(0).d,null)
})

test('暗杠补摸墙尾，杠开只亮胡张，收局实收24枚',t=>{
  const g=deal(t,['1111234567p3459s'],{tail:'9s'})
  const {view,act,tick}=g
  const {kongs,d}=view(0)
  assert.equal(kongs.length,1)
  assert.throws(()=>act(0,['kong',d.wall.at(-1)]))
  act(0,['kong',kongs[0]]);tick(620)
  assert.equal(view(0).d.supplement,d.wall.at(-1))
  assert.equal(view(1).d.supplement,null)
  assert.equal(view(1).d.faces[d.wall.at(-1)],undefined)
  tick(1450)
  assert.equal(view(0).winKind,'杠开')
  act(0,['win'])
  for(const i of seats)checkView(view(i))
  assert.equal(view(0).d.faces[d.wall.at(-1)],'9s')
  const bill=complete(g,4,false)
  assert.equal(bill.shows[0].event.name,'杠开')
  assert.equal(bill.shows[0].price,40)
  assert.deepEqual(bill.history[0].points,[120,-40,-40,-40])
})

test('碰后再摸第四张立刻贴杠，被抢保留碰且只转一次雨',t=>{
  const g=deal(t,['1p','11p','23p12345678911s'],{draws:[null,null,null,'1p']})
  const {view,act,tick}=g
  const first=view(0).d
  act(0,['discard',first.hands[0].find(i=>first.faces[i]==='1p')]);tick(350)
  act(1,['claim','碰'])
  passOthers(g);tick(310)
  for(const seat of [1,2,3,0]){
    const {d}=view(seat)
    act(seat,['discard',d.drawn??d.hands[0][0]])
    tick(350);passOthers(g);tick(1450)
  }
  const tile=view(1).d.drawn
  act(1,['kong',tile]);tick(620)
  assert.deepEqual(view(2).claims,['过','胡'])
  assert.deepEqual(view(2).d.pendingKong,{tile})
  act(2,['claim','胡']);passOthers(g)
  assert.equal(view(1).d.meldsBySeat[0][0].kind,'碰')
  assert.equal(view(1).d.rivers[0].at(-1),tile)
  const bill=complete(g,4,false)
  assert.deepEqual(bill.history[0].transfers.map(p=>p.kind),['及时雨','及时雨','及时雨','转雨','抢杠胡'])
  assert.deepEqual(bill.history[0].points,[-5,-5,15,-5])
  assert.deepEqual(bill.shows.map(s=>s.payments.length),[3,2])
})

test('临时代打保留原位，回来后撤销未执行动作，停桌清除计时',t=>{
  const g=deal(t,[])
  const {setAway,act,view,tick}=g
  const before=view(0)
  setAway(0,true)
  assert.deepEqual(view(3).bots,[1])
  assert.throws(()=>act(0,['discard',before.d.drawn]))
  tick(400)
  setAway(0,false)
  tick(1000)
  assert.deepEqual(view(0),before)
  setAway(0,true)
  tick(800)
  assert.equal(view(1).phase,'anim')
  g.stop()
  const stopped=view(1)
  tick(30000)
  assert.deepEqual(view(1),stopped)
  assert.throws(()=>act(1,['seat']))
})

for(const humans of [1,2,3,4])test(humans+' 真人，余席电脑补位，整手无泄漏、四席零和',t=>{
  const g=start(t,{players:[2,0,3,1].slice(0,humans),exchangeEnabled:true,random:seeded(103+humans)})
  assert.throws(()=>g.view(humans))
  assert.throws(()=>g.act(0,['redeal']))
  const end=complete(g,humans)
  assert.equal(end.history.length,1)
  assert.equal(end.history[0].points.reduce((sum,v)=>sum+v),0)
  assert.deepEqual(end.can,[])
  assert.throws(()=>g.act(0,['next']))
})
