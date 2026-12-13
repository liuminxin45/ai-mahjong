import test from 'node:test'
import assert from 'node:assert/strict'
import { countsOf } from '../../../src/engine/index.ts'
import { seaLesson, discard, draw, score, win, winKind } from './deal.js'
import { botTurn } from './strategy.js'

function verify(d) {
  const all = [...d.rivers.flat(), ...d.hands.flat(), ...d.wall]
  assert.equal(d.dealer, 0)
  assert.equal(all.length, 72)
  assert.equal(new Set(all.map(t => t.id)).size, 72)
  assert.deepEqual(countsOf(all.map(t => t.tile)), Array(18).fill(4))
  assert.ok(d.rivers.every(r => r.length <= 5))
}

test('海底捞：庄家摸到最后一张九筒，留给本人确认自摸', () => {
  const d = seaLesson('ocean')
  verify(d)
  assert.equal(d.turn, 0)
  assert.equal(d.rivers[0].at(-1).tile, '9s')
  assert.equal(d.wall.length, 0)
  assert.equal(d.drawn.tile, '9p')
  assert.equal(d.hands[0].at(-1), d.drawn)
  assert.deepEqual(d.winners, [])
  assert.equal(botTurn(d, 0).kind, '胡')
  assert.equal(winKind(d, 0), '自摸')
  win(d, 0)
  assert.deepEqual(d.points, [30,-10,-10,-10])
  verify(d)
})

test('海底炮：庄家打九条，教学右家摸到最后一张九筒后原张打出', () => {
  const d = seaLesson('last')
  verify(d)
  assert.equal(d.turn, 0)
  assert.equal(d.hands[0].length, 14)
  assert.equal(d.drawn.tile, '9s')
  assert.equal(botTurn(d, 0).tile, d.drawn)
  assert.equal(d.wall.length, 1)
  const nine = d.drawn
  discard(d, nine)
  for (const seat of [1,2,3]) assert.equal(score(d, nine, seat), null)
  const final = draw(d)
  assert.equal(d.turn, 1)
  assert.equal(d.wall.length, 0)
  assert.equal(final.tile, '9p')
  assert.equal(score(d, null, 1), null)
  discard(d, d.drawn)
  assert.equal(d.rivers[1].at(-1), final)
  assert.equal(winKind(d, 0, final), '接炮')
  win(d, 0, final)
  assert.equal(d.winTiles[0], final)
  assert.deepEqual(d.points, [5,-5,0,0])
  verify(d)
})
