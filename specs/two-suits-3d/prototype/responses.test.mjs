import test from 'node:test'
import assert from 'node:assert/strict'
import {roomSeats,responseWindow} from './responses.js'

test('一至四名真人按顺序入座，不足四人由电脑补齐',()=>{
  for(let n=1;n<=4;n++){
    const people=['a','b','c','d'].slice(0,n)
    const seats=roomSeats(people)
    assert.equal(seats.length,4)
    assert.deepEqual(seats.slice(0,n),people.map(person=>({person})))
    assert.deepEqual(seats.slice(n),Array(4-n).fill({bot:true}))
  }
  for(const bad of [null,[],['a','a'],[''],['a','b','c','d','e']]){
    assert.throws(()=>roomSeats(bad),/一至四名不同的玩家/)
  }
})

const legal=()=>true
test('等齐后一次裁决，先碰不能截胡，多响按放炮者之后的座次排列',()=>{
  const w=responseWindow({from:2})
  assert.ok(w.submit(0,'碰'))
  assert.ok(w.submit(1,'胡'))
  assert.equal(w.resolve(legal),null)
  assert.ok(w.submit(3,'胡'))
  assert.deepEqual(w.resolve(legal),{wins:[3,1],meld:null})
  assert.equal(w.resolve(legal),null)
  assert.equal(w.submit(0,'胡'),false)
})

test('跳过已胡者和出牌人，拒绝重复及未知操作，全部过则继续行牌',()=>{
  const w=responseWindow({from:2,winners:[1]})
  assert.deepEqual(w.seats,[3,0])
  assert.deepEqual(w.actions,['过','碰','杠','胡'])
  assert.equal(w.submit(1,'胡'),false)
  assert.equal(w.submit(2,'碰'),false)
  assert.equal(w.submit(3,'吃'),false)
  assert.ok(w.submit(0,'过'))
  assert.equal(w.submit(0,'杠'),false)
  assert.ok(w.submit(3,'过'))
  assert.deepEqual(w.resolve(legal),{wins:[],meld:null})
})

test('只保留合法应牌，胡优先于杠，杠优先于碰，同级按座次',()=>{
  for(const [actions,blocked,expected] of [
    [['杠','碰','胡'],[],{wins:[1],meld:null}],
    [['碰','杠','胡'],[1],{wins:[],meld:{seat:0,kind:'杠'}}],
    [['碰','杠','胡'],[0,1],{wins:[],meld:{seat:3,kind:'碰'}}],
    [['碰','碰','过'],[],{wins:[],meld:{seat:3,kind:'碰'}}],
    [['碰','杠','胡'],[0,1,3],{wins:[],meld:null}]
  ]){
    const w=responseWindow({from:2})
    for(const i of [2,1,0])w.submit(w.seats[i],actions[i])
    assert.deepEqual(w.resolve((seat,kind)=>!blocked.includes(seat)&&kind===actions[w.seats.indexOf(seat)]),expected)
  }
})

test('抢杠及最后一张只允许胡或过，仍可一炮多响',()=>{
  const w=responseWindow({from:3,onlyWin:true})
  assert.deepEqual(w.actions,['过','胡'])
  assert.equal(w.submit(1,'杠'),false)
  assert.equal(w.submit(2,'碰'),false)
  assert.ok(w.submit(2,'胡'))
  assert.ok(w.submit(0,'胡'))
  assert.ok(w.submit(1,'过'))
  assert.deepEqual(w.resolve(legal),{wins:[0,2],meld:null})
})
