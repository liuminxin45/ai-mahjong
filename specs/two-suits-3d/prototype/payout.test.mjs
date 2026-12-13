import test from 'node:test'
import assert from 'node:assert/strict'
import {deal, win} from './deal.js'
import {rewardTier} from './reward.js'
import {celebration} from './victory.js'

test('奖励只封顶演出，清一色龙七对自摸每家实付 320 分',()=>{
  assert.deepEqual([0,5,20,35,40,75,80,155,160,320].map(rewardTier),[0,0,0,0,40,40,80,80,160,160])
  const d=deal()
  const pool=[...d.hands.flat(),...d.wall,...d.rivers.flat()]
  const hand=Array.from('11112233445566',rank=>{
    const i=pool.findIndex(t=>t.tile===rank+'p')
    assert.ok(i>=0)
    return pool.splice(i,1)[0]
  })
  d.hands=[hand,...[1,2,3].map(()=>pool.splice(0,13))]
  d.rivers=d.rivers.map(()=>pool.splice(0,2))
  d.wall=pool
  d.drawn=hand.at(-1)
  assert.equal(d.wall.length,11)
  const result=win(d,0)
  assert.equal(result.fan,6)
  assert.deepEqual(d.transfers.map(p=>p.points),[320,320,320])
  assert.deepEqual(d.transfers.map(p=>rewardTier(p.points)),[160,160,160])
  assert.deepEqual(d.points,[960,-320,-320,-320])
})

test('胡法演出记住当下胡张，后续墙空不改变先前杠上炮',()=>{
  const d=deal(), t=d.rivers[3].at(-1)
  d.kongDiscard=t
  const payments=[{kind:'接炮',items:[],tile:t.tile}]
  const first=celebration(d,[0],t,payments)
  d.wall.length=0
  assert.equal(first.name,'杠上炮')
  assert.equal(first.code,t.tile)
  assert.equal(celebration(d,[0],t,payments).name,'海底炮')
  assert.equal(celebration(d,[0],t,[{kind:'抢杠胡',items:[]}]).name,'抢杠胡')
})
