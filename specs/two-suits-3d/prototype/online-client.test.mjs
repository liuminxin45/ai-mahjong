import test from 'node:test'
import assert from 'node:assert/strict'
import { hydrate } from './online-client.js'
import { kongLesson,kongOptions,kong,drawSupplement,visibleTiles,score } from './deal.js'

test('暗杠两端保持扣下，选牌听口和杠开计分仍能使用完整副露',()=>{
  const d=kongLesson('open')
  kong(d,0,kongOptions(d)[0])
  drawSupplement(d)
  const id=t=>t?.id??null
  const ids=group=>group.map(id)
  const state={hands:d.hands.map(ids),rivers:d.rivers.map(ids),wall:ids(d.wall),
    drawn:id(d.drawn),turn:0,winTiles:d.winTiles.map(id),supplement:id(d.supplement),
    winners:[],faces:Object.fromEntries([...visibleTiles(d)].map(t=>[t.id,t.tile])),
    meldsBySeat:d.meldsBySeat.map(groups=>groups.map(m=>({tiles:ids(m),kind:m.kind,from:m.from})))}
  const pool=Array.from({length:72},(_,i)=>({id:i+1}))
  const copy=hydrate({d:state,phase:'turn'},pool)
  assert.equal(score(copy).points,40)
  const [m]=copy.melds
  assert.deepEqual(m.filter(t=>visibleTiles(copy).has(t)),m.slice(1,3))
  assert.equal(state.faces[m[0].id],undefined)
  const hands=copy.hands.slice()
  hands[0]=hands[0].filter(t=>t!==copy.drawn)
  assert.ok(score({...copy,hands,drawn:null},copy.drawn))
})
