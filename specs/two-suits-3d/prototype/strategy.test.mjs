// node --import tsx --test specs/two-suits-3d/prototype/strategy.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, parseHand } from '../../../src/engine/index.ts'
import { deal, discard, draw, kong, kongLesson, kongOptions, opening, score } from './deal.js'
import { botTurn, botClaim, botExchange } from './strategy.js'

// Do not even expose a hand size or a way to enumerate the remaining wall.
function privateView(d,seat) {
  return new Proxy(d, {
    get(target,key) {
      if (key === 'hands') return new Proxy(target.hands, {
        get(hands,k) {
          assert.equal(k,String(seat),'读取了其他座位手牌')
          return hands[k]
        }
      })
      if (key === 'wall') return new Proxy(target.wall, {
        get(wall,k) {
          assert.equal(k,'length','读取了牌墙内容')
          return wall.length
        }
      })
      assert.ok(!['physicalWall','dealSteps'].includes(key),'读取了开局牌序')
      return target[key]
    }
  })
}

// Partial observations for decisions that differ only by public information.
function situation(hand,wall,offer,seen='') {
  let id = 0
  const tiles = code => parseHand(code).map(tile => ({id:++id,tile}))
  const d = deal()
  d.wall = {length:wall}
  d.hands[0] = tiles(hand)
  d.rivers = [[],offer ? tiles(offer) : [],tiles(seen),[]]
  d.turn = offer ? 1 : 0
  d.drawn = offer ? null : d.hands[0].at(-1)
  return privateView(d,0)
}

function claim(hand,offer,wall=16,seen='') {
  const d = situation(hand,wall,offer,seen)
  return botClaim(d,0,d.rivers[1].at(-1))
}

test('摸打和接炮只读本家与公开信息，返回原有牌实体且不改局面', () => {
  const d = deal()
  const before = structuredClone(d)
  const a = botTurn(privateView(d,0),0)
  assert.equal(a.kind,'打')
  assert.equal(a.tile,d.drawn)
  assert.deepEqual(d,before)
  discard(d,a.tile)
  const drawn = draw(d)
  const right = botTurn(privateView(d,1),1)
  assert.equal(right.kind,'打')
  assert.ok(d.hands[1].includes(right.tile))
  discard(d,drawn)
  const shot = d.rivers[1].at(-1)
  assert.equal(botClaim(privateView(d,0),0,shot),'胡')
  assert.equal(botClaim(privateView(d,0),0,{...shot}),'过')
})

test('七对有足够活张时可过平胡，余张少、墙尾、庄家首打及自摸都收手', () => {
  const hand = '112233p4455667s'
  const d = situation(hand,16,'4s')
  assert.equal(score(d,d.rivers[1][0]).points,5)
  assert.equal(score(d,{tile:'7s'}).points,20)
  assert.equal(claim(hand,'4s'),'过')
  assert.equal(claim(hand,'4s',16,'77s'),'胡')
  assert.equal(claim(hand,'4s',2),'胡')
  assert.equal(claim(hand,'7s'),'胡')
  const fast = situation(hand,16,'4s')
  fast.meldsBySeat[2].push(copies('888p'),copies('999p'))
  assert.equal(botClaim(fast,0,fast.rivers[1][0]),'胡')
  d.dealer = d.turn
  assert.equal(botClaim(d,0,d.rivers[1][0]),'胡')
  assert.equal(botTurn(situation(hand+'4s',16),0).kind,'胡')
})

test('舍七条做清一色，六筒接炮可得二十分', () => {
  const d = situation('123456789p2346p7s',16)
  const a = botTurn(d,0)
  assert.equal(a.tile.tile,'7s')
  d.hands[0].splice(d.hands[0].indexOf(a.tile),1)
  assert.equal(score(d,{tile:'6p'}).points,20)
})

test('公开牌耗尽七条时改留九条，避免等死张', () => {
  const hand = '112233p44556679s'
  assert.equal(botTurn(situation(hand,16),0).tile.tile,'9s')
  assert.equal(botTurn(situation(hand,16,null,'777s'),0).tile.tile,'7s')
})

test('一向听时按有效张数选牌，墙尾改跟打三家已出过的四条', () => {
  const hand='12345p1245s55677p'
  const d = situation(hand,14)
  for (const river of d.rivers.slice(1)) river.push({tile:'4s'})
  // Independent exhaustive engine check. The old adjacency heuristic chose
  // 5p (8 improvements) over 1s or 2s (11); all three are one step away.
  const {discards}=analyze({hand:parseHand(hand),visible:{'4s':3}})
  const pick=botTurn(d,0).tile.tile
  assert.ok(['1s','2s'].includes(pick))
  assert.equal(discards.find(d=>d.tile===pick).ukeire,11)
  assert.equal(discards.find(d=>d.tile==='5p').ukeire,8)
  d.wall = {length:1}
  assert.equal(botTurn(d,0).tile.tile,'4s')
})

test('有进展才碰杠，避免拆七对和破坏现有听口，墙空不能碰杠', () => {
  assert.equal(claim('99123456p12358s','9p'),'碰')
  assert.equal(claim('112233p4455667s','2p'),'过')
  assert.equal(claim('999123456p1255s','9p'),'杠')
  assert.equal(claim('1112345p445566s','1p'),'过')
  assert.equal(claim('999123456p1255s','9p',0),'过')
  const d = situation('11112233445678p',16)
  assert.equal(kongOptions(d)[0].kind,'暗杠')
  assert.equal(botTurn(d,0).kind,'打')
  assert.equal(botTurn(situation('1111234567p3559s',16),0).option.kind,'暗杠')
})

test('及时贴杠后只能抢胡或过，对手也不能查看贴杠者的手牌', () => {
  const d = kongLesson('rob')
  const a = botTurn(privateView(d,0),0)
  assert.equal(a.kind,'杠')
  assert.equal(a.option.kind,'贴杠')
  assert.equal(a.option.timely,true)
  kong(d,0,a.option)
  const votes = [1,2,3].map(i=>botClaim(privateView(d,i),i,d.pendingKong.tile))
  assert.deepEqual(votes,['胡','过','过'])
})

function copies(code){
  return parseHand(code).map((tile,id)=>({tile,id}))
}

test('两枚清一色听牌胜过三枚平胡，公开耗尽后不再追清一色',()=>{
  const hand='2233444567889p9s'
  const d=situation(hand,16)
  assert.equal(botTurn(d,0).tile.tile,'9s')
  discard(d,d.drawn)
  assert.equal(score(d,{tile:'8p'}).points,20)
  const low=situation(hand,16,null,'88p')
  const a=botTurn(low,0)
  assert.equal(a.tile.tile,'8p')
  discard(low,a.tile)
  assert.equal(score(low,{tile:'9s'}).points,5)
})

test('同一张及时贴杠，面对两副筒子明刻时避开抢杠风险',()=>{
  const d=situation('233468p1569s5p',19)
  d.meldsBySeat[0].push(copies('555p'))
  assert.equal(botTurn(d,0).option.timely,true)
  d.meldsBySeat[1].push(copies('111p'),copies('999p'))
  assert.equal(botTurn(d,0).kind,'打')
})

test('墙空后不再为下一摸做牌，优先舍无人能用的牌',()=>{
  const d=situation('12345p1245s55677p',0,null,'3333444s')
  // The 4s cannot form a pair or a triplet, but 5s/6s could still combine.
  d.rivers[3].push(...copies('6666s'))
  assert.equal(botTurn(d,0).tile.tile,'4s')
})

test('换牌不拆一筒暗刻，送三张同门原实体，不依赖排序或改动手牌',()=>{
  const hand=copies('111679p1234567s')
  const before=structuredClone(hand)
  const sent=botExchange(hand)
  assert.deepEqual(sent.map(t=>t.tile),['6p','7p','9p'])
  assert.ok(sent.every(t=>hand.includes(t)))
  assert.deepEqual(hand,before)
  assert.deepEqual(botExchange(hand.slice().reverse()),sent)
  for(const code of ['11223344556677p','1111223344567s','12p11223345678s']){
    const tiles=copies(code),choice=botExchange(tiles)
    assert.equal(choice.length,3)
    assert.equal(new Set(choice).size,3)
    assert.ok(choice.every(t=>tiles.includes(t)&&t.tile[1]===choice[0].tile[1]))
  }
})

test('置换对手暗手和未摸牌，四个庄位的决策均不受影响',()=>{
  for(let dealer=0;dealer<4;dealer++){
    let seed=1247+dealer
    const d=opening(()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32,
      {red:2,blue:5,dealer,exchangeEnabled:false})
    const move=botTurn(privateView(d,dealer),dealer)
    const other=d.hands[(dealer+1)%4]
    for(let i=0;i<other.length;i++) [other[i],d.wall[i]]=[d.wall[i],other[i]]
    d.wall.reverse()
    assert.deepEqual(botTurn(d,dealer),move)
  }
})
