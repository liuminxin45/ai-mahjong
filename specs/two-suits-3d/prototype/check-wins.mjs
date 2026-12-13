import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'

const out=new URL('../../../artifacts/two-suits-3d/',import.meta.url)
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  const p=await browser.newPage({viewport:{width:912,height:430},hasTouch:true})
  const errors=[]
  p.on('pageerror',e=>{console.error(e);errors.push(e.message)})
  p.on('console',e=>{if(e.type()==='error')errors.push(e.text())})
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  const start=new Date('2026-12-13T00:00:00Z')
  await p.clock.install({time:start})
  await p.clock.pauseAt(new Date(+start+1000))
  await p.goto(new URL('table.html',import.meta.url).href)
  const tick=ms=>p.clock.fastForward(ms)
  const click=selector=>p.locator(selector).evaluate(el=>el.click())
  const phase=()=>p.locator('#stage').getAttribute('data-phase')
  const until=async target=>{
    for(let i=0;i<36&&await phase()!==target;i++)await tick(390)
    assert.equal(await phase(),target)
  }
  const shot=async name=>{
    await p.screenshot({path:fileURLToPath(new URL(name+'.png',out))})
    console.log(name)
  }
  async function sample(id){
    await click('#info')
    await click('[data-case='+id+']')
    await tick(140)
  }
  const press=k=>p.keyboard.press(k)
  const play=async()=>{await press('ArrowLeft');await press('Enter')}
  const handsOff=()=>p.locator('#stage').evaluate(el=>
    !el.dataset.coins&&!el.dataset.victory&&!el.querySelector('[data-reward]'))
  const watch=async(name,id,ms)=>{
    // Finish the hand using only the normal controls. A win may leave two
    // opponents in play. No current-hand effect can run in this interval.
    for(let i=0;i<200;i++){
      const state=await phase()
      if(state==='payout')break
      assert.ok(await handsOff(),state)
      if(state==='turn')await play()
      if(state==='claim')await click('.pass')
      await tick(1350)
    }
    assert.equal(await phase(),'payout')
    if(name==='抢杠胡'){
      assert.equal(await p.locator('#stage').getAttribute('data-coins'),'3')
      await tick(2301)
    }
    assert.equal(await p.locator('#stage').getAttribute('data-victory'),name)
    await tick(ms)
    await shot(id)
    assert.deepEqual(errors,[])
  }
  await tick(250)
  await shot('cast-final')
  await sample('mid')
  await shot('assist')
  await sample('ocean')
  await click('.hu')
  await watch('海底捞','last-draw',645)
  await until('over')
  assert.deepEqual(await p.locator('tfoot th:not(:first-child)').allTextContents(),['+30','-10','-10','-10'])
  await click('#back')
  await sample('last')
  await play()
  await until('claim')
  await click('.hu')
  await watch('海底炮','last-hit',330)
  await until('over')
  assert.deepEqual(await p.locator('tfoot th:not(:first-child)').allTextContents(),['+5','-5','0','0'])
  await click('#back')
  await sample('open')
  await click('.kong')
  await until('turn')
  await click('.hu')
  await watch('杠开','kong-win',458)
  await tick(753)
  assert.equal(await p.locator('[data-reward]').getAttribute('data-reward'),'40')
  await tick(1201)
  assert.equal(await p.locator('#stage').getAttribute('data-coins'),'24')
  await click('#skip')
  assert.ok(await handsOff())
  assert.match(await p.locator('.harvest').textContent(),/丰收 · 单家 40 分/)
  await click('#back')
  await sample('rob')
  await click('.kong')
  await tick(650)
  await watch('抢杠胡','rob-win',438)
  await tick(774)
  assert.equal(await p.locator('#stage').getAttribute('data-coins'),'4')
  assert.match(await p.locator('#tip').textContent(),/转雨 3 枚.*抢杠胡 1 枚/)
  await click('#skip')
  await click('#back')
  for(const id of ['heaven','earth']){
    await sample(id)
    await click('#roll')
    await until('exchange')
    for(let i=0;i<3;i++){await press('ArrowRight');await press('Space')}
    await click('#swap')
    await until('turn')
    if(id==='heaven'){
      await click('.hu')
      await watch('天胡','royal-win',525)
    }else{
      await tick(170)
      const rank=await p.locator('#suggestion').getAttribute('data-tile')
      assert.equal(rank,'7p')
      await press('ArrowRight');await press('ArrowRight');await press('Enter')
      await tick(310);await tick(320)
      await watch('地胡','earth-win',540)
    }
    await click('#skip')
    await click('#back')
  }
  assert.equal(await p.locator('#hints').count(),0)
  for(const price of [40,80,160]){
    await click('#info')
    await click('[data-price="'+price+'"]')
    assert.equal(await phase(),'payout')
    assert.equal(await p.locator('[data-reward]').getAttribute('data-reward'),String(price))
    if(price===160)assert.match(await p.locator('[data-reward]').textContent(),/满牌/)
    await tick(550)
    await p.evaluate(()=>document.getAnimations().forEach(a=>{a.pause();a.currentTime=550}))
    await shot('prize-'+price)
    await tick(650)
    assert.equal(await p.locator('#stage').getAttribute('data-coins'),String(price*3/5))
    await tick(3000)
    assert.equal(await phase(),'lobby')
    assert.equal(await p.locator('#hints').count(),0)
    assert.ok(await handsOff())
  }
  assert.deepEqual(errors,[])
  console.log('6 effects, 2 last-tile hands, no extra fan, no network')
}finally{await browser.close()}
