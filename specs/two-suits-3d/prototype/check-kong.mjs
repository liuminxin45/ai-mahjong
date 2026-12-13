import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
const out=new URL('../../../artifacts/two-suits-3d/',import.meta.url)
try{
  const p=await browser.newPage({viewport:{width:844,height:390},hasTouch:true})
  const errors=[],network=[]
  p.on('pageerror',e=>{console.error(e);errors.push(e.message)})
  p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  const start=new Date(2026,11,13,10)
  await p.clock.install({time:start})
  await p.clock.pauseAt(new Date(+start+1000))
  await p.goto(new URL('table.html',import.meta.url).href)
  const tick=ms=>p.clock.fastForward(ms)
  const click=selector=>p.locator(selector).evaluate(e=>e.click())
  const phase=()=>p.locator('#stage').getAttribute('data-phase')
  const shot=async name=>{
    await p.screenshot({path:fileURLToPath(new URL(name+'.png',out))})
    console.log(name)
  }
  const sample=async key=>{
    await click('#info')
    await click('[data-case='+key+']')
    await tick(80)
  }
  const totals=()=>p.locator('tfoot th:not(:first-child)').evaluateAll(nums=>nums.map(n=>Number(n.textContent)))
  const hiddenScores=async()=>{
    const names=await p.locator('#player,#seats .name').allTextContents()
    assert.equal(names.length,4)
    for(const name of names)assert.doesNotMatch(name,/[东南西北]|[+−-]\d/)
    for(const s of ['#say','#tip'])assert.doesNotMatch(await p.locator(s).textContent(),/[+−-]\d|\d+\s*[枚分番]/)
    await click('#score')
    const board=await p.locator('#content').textContent()
    assert.match(board,/本局结束后公布分数/)
    assert.doesNotMatch(board,/[东南西北]|杠开|抢杠|及时雨|转雨|[+−-]\d/)
    assert.equal(await p.locator('#content tbody tr,#content details,#content .record').count(),0)
    assert.deepEqual(await totals(),[0,0,0,0])
    await click('#ok')
  }
  // The remaining seats play on after a win. For the robbery lesson, pass
  // all later claims and discard our actual drawn tile on each new turn.
  async function finish(expected){
    for(let i=0;i<100;i++){
      const state=await phase()
      if(state==='payout')break
      assert.notEqual(state,'over','必须先走收局演出')
      if(state==='claim')await click('#choices .pass')
      if(state==='turn'){
        await p.keyboard.press('ArrowLeft')
        await p.keyboard.press('Enter')
      }
      await tick(710)
    }
    assert.equal(await phase(),'payout')
    assert.ok(await p.locator('#skip').isVisible())
    assert.ok(await p.locator('#sheet').isHidden())
    await click('#skip')
    assert.equal(await phase(),'over')
    assert.ok(await p.locator('#skip').isHidden())
    assert.ok(await p.locator('#sheet').isVisible())
    assert.doesNotMatch(await p.locator('#content').textContent(),/[东南西北]/)
    const names=await p.locator('thead th:not(:first-child)').allTextContents()
    assert.equal(new Set(names).size,4)
    const records=await p.locator('.record').evaluateAll(rows=>rows.map(row=>[row.querySelector('span').textContent,row.querySelector('b').textContent]))
    assert.equal(records.length,expected.length)
    const balance=[0,0,0,0]
    expected.forEach(([from,to,kind,amount],i)=>{
      const [desc,value]=records[i]
      assert.ok(desc.includes(names[from]+' → '+names[to])&&desc.includes(kind),desc)
      assert.equal(Number(value.match(/(\d+)\s*分/)[1]),amount)
      balance[from]-=amount;balance[to]+=amount
    })
    assert.deepEqual(await totals(),balance)
    assert.equal(balance.reduce((a,b)=>a+b),0)
    await tick(4000)
    assert.deepEqual(await totals(),balance,'跳过后不重复入账')
  }
  await tick(60)
  await sample('open')
  assert.equal(await p.locator('.kong').textContent(),'暗杠')
  await click('.kong')
  await tick(675);await tick(260)
  assert.ok(await p.locator('#reveal').isVisible())
  await tick(285)
  await shot('feeling')
  await p.mouse.move(418,180);await p.mouse.down()
  await p.mouse.move(470,210,{steps:3})
  await tick(1050)
  assert.ok(await p.locator('#reveal').isVisible())
  await shot('rub-reveal')
  await p.mouse.up()
  await tick(170);await tick(400)
  assert.equal(await p.locator('.hu').textContent(),'杠开')
  await tick(210)
  await shot('kong')
  await click('.hu')
  await tick(500)
  await hiddenScores()
  for(let i=0;i<12&&await phase()!=='feeling';i++)await tick(170)
  assert.equal(await phase(),'feeling')
  assert.match(await p.locator('.thinking').textContent(),/愣牌/)
  await shot('opponent')
  await finish([[1,0,'杠开',40],[2,0,'杠开',40],[3,0,'杠开',40],[2,1,'自摸',10],[3,1,'自摸',10]])
  assert.deepEqual(await totals(),[120,-20,-50,-50])
  const text=await p.locator('details').innerText()
  assert.equal(text.match(/杠开 九条/g)?.length,3)
  assert.equal(text.match(/3 番\s+40 分/g)?.length,3)
  await shot('kong-scores')
  await click('#back')
  await sample('rob')
  assert.equal(await p.locator('.kong').textContent(),'贴杠')
  await click('.kong')
  await tick(440)
  await hiddenScores()
  await shot('pending')
  await tick(500);await tick(400)
  await hiddenScores()
  await finish([[1,0,'及时雨',5],[2,0,'及时雨',5],[3,0,'及时雨',5],[0,1,'转雨',15],[0,1,'抢杠胡',5]])
  assert.deepEqual(await totals(),[-5,15,-5,-5])
  assert.equal(await p.locator('.record').count(),5)
  assert.match(await p.locator('details').innerText(),/转雨/)
  assert.match(await p.locator('details').innerText(),/抢杠胡/)
  await shot('rain')
  assert.deepEqual(errors,[])
  assert.deepEqual(network,[])
  console.log('OK kong, wall tail, reveal gestures, robbery, rain transfers')
}finally{await browser.close()}
