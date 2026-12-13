// node --import tsx --test specs/two-suits-3d/prototype/match.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { deal, opening, exchange, draw, discard, win } from './deal.js'
import { newMatch, rollSeats, beginHand, canRedeal, finishHand } from './match.js'

function seated(options, rolls = [6,5,4,3]) {
  const m = newMatch(options)
  assert.deepEqual(rollSeats(m, rolls), [])
  return m
}

function shuffled(seed, options) {
  return opening(() => (seed = (Math.imul(1664525,seed) + 1013904223) >>> 0) / 2**32, options)
}

function exhaust(d) {
  while (d.wall.length) discard(d, draw(d))
}

test('同点只在原组分先后，本人固定坐下方，最高点东家先做庄', () => {
  const m = newMatch()
  assert.equal(m.rounds, 4)
  assert.deepEqual(m.players, [0,1,2,3])
  assert.deepEqual(rollSeats(m, [6,6,3,1]), [0,1])
  assert.equal(m.dealer, null)
  assert.deepEqual(m.winds, [])
  assert.throws(() => beginHand(m, shuffled(1)), /定座/)
  assert.deepEqual(rollSeats(m, [1,3,null,null]), [])
  assert.deepEqual(m.players, [0,2,3,1])
  assert.deepEqual(m.winds, ['南','西','北','东'])
  assert.equal(m.dealer, 3)
  assert.throws(() => rollSeats(m, [1,2,3,4]), /已经定座/)
})

test('两组同点可分开重掷，非法骰点和越组重掷不改变进度', () => {
  const m = newMatch()
  for (const invalid of [null, [], [1,2,3,7], [1,2,3,0], [1,2,,3], [1,2,3,'4']]) {
    assert.throws(() => rollSeats(m, invalid))
  }
  assert.deepEqual(rollSeats(m, [4,6,6,4]), [0,1,2,3])
  assert.deepEqual(rollSeats(m, [6,1,2,6]), [0,3])
  assert.throws(() => rollSeats(m, [4,3,null,3]))
  assert.throws(() => rollSeats(m, [4,null,null,null]))
  assert.deepEqual(rollSeats(m, [4,null,null,3]), [])
  assert.deepEqual(m.players, [0,3,2,1])
  assert.deepEqual(m.winds, ['西','北','东','南'])
  assert.equal(m.dealer, 2)
})

test('四人不可重发、换规则或换庄家，最后一摸仍要打牌，流局连庄', () => {
  const m = seated({rounds: 1, exchangeEnabled: false}, [5,6,4,2])
  assert.equal(m.dealer, 3)
  const options = {dealer: 3, exchangeEnabled: false, red: 2, blue: 6}
  assert.throws(() => beginHand(m, shuffled(4, {...options, dealer: 0})), /庄家/)
  assert.throws(() => beginHand(m, shuffled(4, {...options, exchangeEnabled: true})), /换三张/)
  const d = beginHand(m, shuffled(4, options))
  assert.equal(canRedeal(m), false)
  assert.throws(() => beginHand(m, shuffled(5, options)), /重新发牌/)
  assert.equal(m.active, d)
  discard(d, d.drawn)
  assert.throws(() => finishHand(m, d), /尚未结束/)
  while (d.wall.length > 1) discard(d, draw(d))
  const last = draw(d)
  assert.throws(() => finishHand(m, d), /尚未结束/)
  discard(d, last)
  d.dealer = 2
  assert.throws(() => finishHand(m, d), /庄家/)
  d.dealer = 3
  assert.equal(m.history.length, 0)
  assert.equal(finishHand(m, d).nextDealer, 3)
  assert.deepEqual(m.totals, [0,0,0,0])
  assert.throws(() => beginHand(m, shuffled(6, options)), /已结束/)
})

test('单人重发丢弃已胡分数，三家胡立即收局，只入账一次且流水独立', () => {
  const m = seated({solo: true})
  const old = beginHand(m, deal())
  discard(old, old.drawn)
  const tile = draw(old)
  discard(old, tile)
  win(old, 0, tile)
  assert.equal(canRedeal(m), true)
  const d = beginHand(m, deal())
  assert.throws(() => beginHand(m, d), /重复/)
  assert.throws(() => beginHand(m, old), /重复/)
  exhaust(old)
  assert.throws(() => finishHand(m, old), /当前牌局/)
  assert.deepEqual(m.totals, [0,0,0,0])
  discard(d, d.drawn)
  const first = draw(d)
  discard(d, first)
  win(d, 0, first)
  discard(d, draw(d))
  draw(d)
  win(d, 3)
  const last = draw(d)
  discard(d, last)
  win(d, 2, last)
  assert.equal(d.wall.length, 7)
  const record = finishHand(m, d)
  assert.equal(canRedeal(m), false)
  assert.equal(finishHand(m, d), record)
  assert.deepEqual(m.history, [record])
  assert.deepEqual(record.points, [5,-35,10,20])
  assert.deepEqual(m.totals, [5,-35,10,20])
  assert.deepEqual(record.winners, [0,3,2])
  assert.deepEqual(record.transfers.map(t => [t.from,t.to,t.points]), [[1,0,5],[1,3,10],[2,3,10],[1,2,20]])
  d.points[0] = 42
  d.transfers[0].items.push('改动')
  assert.equal(record.points[0], 5)
  assert.ok(!record.transfers[0].items.includes('改动'))
})

// With this shuffle, both seats 3 and 0 wait on 8p. Seats 1 and 2 each hold one.
function firstDiscard(m) {
  const d = beginHand(m, shuffled(1148))
  exchange(d, 5, d.hands[0].slice(0,3))
  discard(d, d.drawn)
  draw(d)
  const tile = d.hands[1].find(t => t.tile === '8p')
  discard(d, tile)
  win(d, 3, tile)
  return {d, tile}
}

test('首胡一炮双响由放炮者接庄，次局按固定座位累计，旧局回调不打断新局', () => {
  const m = seated({rounds: 2})
  const {d,tile} = firstDiscard(m)
  win(d, 0, tile)
  exhaust(d)
  const one = finishHand(m, d)
  assert.equal(one.dealer, 0)
  assert.equal(m.dealer, 1)
  assert.deepEqual(m.winds, ['东','南','西','北'])
  const next = beginHand(m, shuffled(19, {dealer: 1, red: 2, blue: 6}))
  assert.equal(finishHand(m, d), one)
  assert.equal(m.active, next)
  exchange(next, 2, next.hands[0].slice(0,3))
  const first = next.drawn
  discard(next, first)
  win(next, 0, first)
  exhaust(next)
  const two = finishHand(m, next)
  assert.equal(two.dealer, 1)
  assert.equal(two.nextDealer, 0)
  assert.deepEqual(two.points, [20,-20,0,0])
  assert.equal(m.history.length, 2)
  assert.deepEqual(one.totals, d.points)
  assert.deepEqual(m.totals, d.points.map((n,i) => n + next.points[i]))
})

test('两张同名八筒分两次接炮，首胡者接庄', () => {
  const m = seated()
  const {d,tile} = firstDiscard(m)
  draw(d)
  const other = d.hands[2].find(t => t.tile === tile.tile)
  assert.notEqual(other, tile)
  discard(d, other)
  win(d, 0, other)
  exhaust(d)
  assert.equal(finishHand(m, d).nextDealer, 3)
  assert.equal(m.dealer, 3)
})
