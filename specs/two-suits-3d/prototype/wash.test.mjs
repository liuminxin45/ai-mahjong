import assert from 'node:assert/strict'
import { opening } from './deal.js'
import { stack } from './delivery.js'
import { createWash } from './wash.js'

// Run from the repository root with node --import tsx specs/two-suits-3d/prototype/wash.test.mjs.
// All trials start with precisely the same physical objects, not just the same tile counts.
const deck=Object.freeze(Array.from({length:72},(_,i)=>Object.freeze({
  id:i+1, tile:(i%9+1)+(i%18<9?'p':'s')
})))
const ids=tiles=>tiles.map(t=>t.id)
const sortedIds=tiles=>ids(tiles).sort((a,b)=>a-b)
const kinds=tiles=>tiles.map(t=>t.tile).sort()

// Before the first physics step there are no collisions or computer inputs.
// Opposite strokes must each push their own patch without moving the middle.
function velocities(gestures) {
  const wash=createWash(deck,null,0)
  gestures(wash)
  return wash.bodies.map(b=>[b.velocity.x,b.velocity.z,b.angularVelocity.y])
}
const rest=velocities(()=>{})
const left=velocities(w=>{w.rub(-3,0,0);w.rub(-2,0,0)})
const right=velocities(w=>{w.rub(3,0,17);w.rub(2,0,17)})
assert.notDeepEqual(left,rest)
assert.notDeepEqual(right,rest)
const independent=deck.map((_,i)=>(i%12<6?left:right)[i])
assert.deepEqual(velocities(w=>{
  w.rub(-3,0,0);w.rub(3,0,17)
  w.rub(0,-1,31);w.rub(0,1,31) // Ignore the third touch while two are down.
  w.rub(-2,0,0);w.rub(2,0,17)
}),independent,'两指交错移动不应在指间产生额外推力')
assert.deepEqual(velocities(w=>{
  w.rub(-3,0,0);w.rub(3,0,17)
  w.release(0);w.release(0)
  w.rub(3,2,0) // Reusing the same pointer ID starts a stroke, never a jump.
  w.rub(2,0,17)
}),right,'松开第一指后第二指的轨迹应保留')
assert.deepEqual(velocities(w=>{
  w.rub(-3,0,0);w.rub(3,0,17);w.release(17)
  w.rub(-2,0,0);w.rub(-3,2,88)
}),left,'取消第二指不应中断第一指，新指只记录起点')
for(const action of [w=>w.release(),w=>w.ready(0),w=>w.stack(0)]){
  const result=velocities(w=>{
    w.rub(-3,0,0);w.rub(3,0,17);action(w)
    w.rub(3,0,0);w.rub(-3,0,17)
  })
  assert.deepEqual(result,rest,'全松、确认和收墩均不可跨接旧轨迹')
}
assert.deepEqual(velocities(w=>{
  w.ready(0)
  for(const id of [0,17]){w.rub(3,0,id);w.rub(-3,0,id)}
}),rest,'确认后不应响应后续搓牌')

function trial(gesture,dual=false,snapshots=false) {
  let clock=0, lastImpact=-Infinity, hits=0
  const wash=createWash(deck,energy=>{
    assert.ok(energy>0 && energy<=1)
    assert.ok(clock-lastImpact>=50)
    lastImpact=clock
    hits++
  },clock)
  for(let i=0;i<240;i++){
    clock=i*1000/60
    if(gesture && i<215)wash.rub(3*Math.sin(i*.083*gesture),2*Math.cos(i*.091*gesture))
    if(dual && i<135)wash.rub(-3*Math.sin(i*.09),-2*Math.cos(i*.074),17)
    if(dual && i===135)wash.release(17)
    if(i===215)wash.release()
    if(i===138)wash.ready(2)
    if(i===186)wash.ready(3)
    if(i===234)wash.ready(1)
    wash.tick(clock)
    if(snapshots&&i%12===0)wash.positions().fill(0)
  }
  assert.ok(hits>0,'搓牌未触发碰撞音效')
  wash.ready(0)
  const {wall,duration}=wash.stack(4000)
  assert.deepEqual(sortedIds(wall),ids(deck))
  const physicalOrder=wall.slice()
  for(let i=0;i<=Math.ceil(duration*60/1000);i++) {
    clock=4000+i*1000/60
    wash.tick(clock)
  }
  assert.ok(wash.finished)
  const positions=new Map(wash.bodies.map(b=>[b.tile,b.position]))
  physicalOrder.forEach((tile,i)=>{
    const target=stack({wallStart:-1,breakAt:0},i).pos
    assert.ok(positions.get(tile).distanceTo(target)<.05,'牌墩实际位置与返回实体不一致')
  })

  // Passing null means a hidden call to shuffle would fail. Independently verify
  // the physical draw positions for 1+1, including the two jump tiles.
  const d=opening(null,{dealer:0,red:1,blue:1,physicalWall:wall})
  physicalOrder.forEach((tile,i)=>assert.equal(d.physicalWall[i],tile))
  const dealerSlots=[20,21,22,23,0,1,2,3,16,17,54,55,68,36]
  const expected=dealerSlots.map(i=>physicalOrder[i])
  assert.deepEqual(sortedIds(d.hands[0]),sortedIds(expected))
  assert.ok(expected.every(tile=>d.hands[0].includes(tile)))
  return {wall:ids(wall), hand:kinds(d.hands[0]), hits}
}

const idle=trial(0), first=trial(1), repeat=trial(1), second=trial(2)
assert.deepEqual(first,repeat,'相同物理输入应产生相同的墙序和手牌')
assert.deepEqual(first,trial(1,false,true),'读取和修改网络快照不能影响服务器上的运动、碰撞声和发牌')
const dual=trial(1,true)
assert.deepEqual(dual,trial(1,true),'相同的双指轨迹应产生相同结果')
for(const [a,b] of [[idle,first],[idle,second],[first,second],[first,dual]]){
  assert.notDeepEqual(a.wall,b.wall,'不同搓牌手势应改变实体顺序')
  assert.notDeepEqual(a.hand,b.hand,'不同搓牌手势应改变本人实际牌面')
}
console.log('双指与单指相比改变的墙位',dual.wall.filter((id,i)=>id!==first.wall[i]).length)
console.log('搓牌复测通过', [idle,first,second,dual].map(t=>({
  changedSlots:t.wall.filter((id,i)=>id!==idle.wall[i]).length,
  hand:t.hand.join(' '), hits:t.hits,
})))

// Sending the same body IDs in a different memory order still binds each
// correction to the right back. A binary frame can be a view into a slab.
const server=createWash(deck,null,0,{bots:[]})
const client=createWash(deck.slice().reverse(),null,0,{bots:[]})
for(let i=1;i<=70;i++){
  server.rub(Math.sin(i*.11)*3,Math.cos(i*.09)*2,1,3)
  server.tick(i*1000/60)
}
const bytes=server.positions()
assert.ok(bytes instanceof Uint8Array)
assert.equal(bytes.byteLength,288)
const frame=new Uint8Array(300)
frame.set(bytes,5)
assert.equal(client.correct(frame.subarray(5,293),true),true)
assert.deepEqual(client.positions(),bytes)
const spin=b=>2*Math.atan2(b.quaternion.y,b.quaternion.w)
const angle=(a,b)=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)))
for(const b of client.bodies){
  const expected=server.bodies[b.tile.id-1]
  assert.ok(Math.abs(b.position.x-expected.position.x)<=.00626)
  assert.ok(Math.abs(b.position.z-expected.position.z)<=.00447)
  assert.ok(angle(spin(b),spin(expected))<=.01228)
  assert.ok(Math.abs(b.position.y-expected.position.y)<=.063)
}
assert.equal(client.correct(bytes),false)
assert.equal(client.correct(frame),false)
assert.equal(client.correct(null),false)
assert.deepEqual(client.positions(),bytes)

// The earlier visual position is preserved at receipt, then eases to the
// host over the short arc even if yaw crosses the ±pi branch cut.
const stable=createWash(deck,null,0,{bots:[]})
const replica=createWash(deck,null,0,{bots:[]})
stable.bodies[0].quaternion.setFromEuler(0,-Math.PI+.045,0)
replica.bodies[0].quaternion.setFromEuler(0,Math.PI-.045,0)
replica.bodies[0].position.x-=1.25
const start=replica.bodies[0].position.x
const target=stable.bodies[0].position.x
const snapshot=stable.positions()
assert.equal(replica.correct(snapshot),true)
assert.equal(replica.bodies[0].position.x,start)
assert.deepEqual(replica.positions(),snapshot)
let previous=start
for(let step=1;step<=20;step++){
  replica.tick(step*1000/60)
  const b=replica.bodies[0]
  assert.ok(Math.abs(b.position.x-previous)<.16,'常规校正不能一帧跳过大半张牌')
  assert.ok(angle(spin(b),Math.PI)<.15,'角度跨界不应反向转一整圈')
  previous=b.position.x
}
assert.ok(Math.abs(previous-target)<.02)
const order=ids(server.stack(1500).wall)
assert.deepEqual(ids(replica.stack(1500,order).wall),order)
assert.equal(replica.correct(snapshot,true),false,'迟到的坐标不可移动已封存的墙')
assert.equal(replica.positions(),null)
