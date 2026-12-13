// node --import tsx --test specs/two-suits-3d/prototype/strategy.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseHand } from '../../../src/engine/index.ts'
import { deal, discard, draw, kong, kongLesson, kongOptions, score } from './deal.js'
import { botTurn, botClaim } from './strategy.js'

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

test('墙尾更重视防守，优先跟打三家都打过的四条', () => {
  const d = situation('12345p1245s55677p',14)
  for (const river of d.rivers.slice(1)) river.push({tile:'4s'})
  assert.equal(botTurn(d,0).tile.tile,'5p')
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
