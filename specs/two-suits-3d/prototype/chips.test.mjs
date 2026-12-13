import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, Matrix4, Vector3 } from 'three'
import { chipShow, coinSound } from './chips.js'

// Capture the actual mono samples submitted to Web Audio.
function render(count,ms){
  let samples,stops=0
  const ctx={
    createBuffer(channels,size,rate){
      assert.equal(channels,1)
      assert.equal(rate,24000)
      samples=new Float32Array(size)
      return {getChannelData:()=>samples}
    },
    createBufferSource(){
      return {connect(){},disconnect(){},start(){},stop(){stops++;this.onended()}}
    }
  }
  const stop=coinSound(ctx,ms,count)
  stop();stop()
  assert.equal(stops,1)
  return samples
}

test('四档金币声依次增加碰撞密度和余音，峰值留足播报空间',()=>{
  let previousLength=0,previousActive=0,previousTail=0
  for(const n of [1,4,16,48]){
    const a=render(n),bucket=120 // 5 ms
    const peak=a.reduce((p,x)=>Math.max(p,Math.abs(x)),0)
    assert.ok(peak>.05&&peak<=.131)
    const rms=Math.sqrt(a.reduce((s,x)=>s+x*x,0)/a.length)
    assert.ok(rms>.002&&rms<.02)
    let active=0
    for(let i=0;i<a.length;i+=bucket)if(a.subarray(i,i+bucket).some(x=>Math.abs(x)>.008))active++
    const tail=a.findLastIndex(x=>Math.abs(x)>.001)-Math.round(a.length*.775)
    assert.ok(a.length>previousLength&&active>previousActive&&tail>previousTail)
    for(const beat of [.09,.37,.775])assert.ok(a.subarray(a.length*beat,a.length*beat+bucket).some(x=>Math.abs(x)>.01))
    previousLength=a.length;previousActive=active;previousTail=tail
  }
  for(const [n,ms] of [[1,2200],[2,2300],[7,2300],[8,2500],[31,2500],[32,2800]]){
    assert.equal(render(n).length,ms*24)
  }
  assert.equal(render(32,2430).length,2430*24)
})

test('推入中央再分摞收回，三人支付的 24 枚和大额支付不重叠、不改分',t=>{
  t.mock.method(performance,'now',()=>0)
  const ctx={createLinearGradient:()=>({addColorStop(){}}),translate(){},fillRect(){},beginPath(){},arc(){},stroke(){},fillText(){}}
  const scene=new Group()
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  let chips
  try{chips=chipShow(scene)}finally{delete globalThis.document}
  for(const amount of [8,64,1]){
    const payments=[1,2,3].map(from=>Object.freeze({from,to:0,points:5*amount}))
    chips.play(Object.freeze(payments),2800)
    const group=scene.children[0],mesh=group.children.find(c=>c.isInstancedMesh)
    assert.equal(mesh.count,amount*3)
    function positions(fraction){
      chips.update(2800*fraction)
      return Array.from({length:mesh.count},(_,i)=>{
        const mat=new Matrix4()
        mesh.getMatrixAt(i,mat)
        return new Vector3().setFromMatrixPosition(mat)
      })
    }
    const start=positions(.085)
    for(let i=0;i<start.length;i++){
      const tray=group.children[payments[Math.floor(i/amount)].from]
      assert.ok(Math.abs(start[i].x-tray.position.x)<.7)
    }
    for(const [fraction,x,z] of [[.51,0,0],[.93,-3.44,2.06]]){
      const coins=positions(fraction)
      assert.ok(coins.every(pos=>Math.abs(pos.x-x)<1.1&&Math.abs(pos.z-z)<.4))
      assert.equal(new Set(coins.map(p=>p.toArray().join())).size,mesh.count)
    }
    chips.update(2800)
    assert.equal(chips.active,false)
  }
})
