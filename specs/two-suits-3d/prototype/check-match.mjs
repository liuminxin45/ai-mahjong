import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
const out=new URL('../../../artifacts/two-suits-3d/',import.meta.url)
try{
  const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true})
  const errors=[], network=[]
  page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  const shot=async name=>{
    await page.screenshot({path:fileURLToPath(new URL(name+'.png',out))})
    console.log(name)
  }
  // Stop time between steps so a slow software renderer can inspect moving tiles.
  const start=new Date(2026,11,13,10)
  await page.clock.install({time:start})
  await page.clock.pauseAt(new Date(+start+1000))
  await page.goto(new URL('table.html',import.meta.url).href)
  const tick=ms=>page.clock.fastForward(ms)
  const phase=()=>page.locator('#stage').getAttribute('data-phase')
  // Measure the two actual rendered dice inside the dial, excluding the walls.
  const dicePixels=async()=>{
    const clip={x:367,y:128,width:110,height:98}
    const pixels=await sharp(await page.screenshot({clip})).removeAlpha().raw().toBuffer()
    let red=0,blue=0
    for(let i=0;i<pixels.length;i+=3){
      const r=pixels[i],g=pixels[i+1],b=pixels[i+2]
      if(r>150&&r>g*2&&r>b*2)red++
      if(b>140&&b>g*1.5&&b>r*2)blue++
    }
    return [red,blue]
  }
  const click=(id,rolls=[])=>page.evaluate(({id,rolls})=>{
    const old=Math.random
    // Override the next dice without adding any test controls to the playable bundle.
    Math.random=()=>rolls.length?(rolls.shift()-.5)/6:old()
    try{document.getElementById(id).click()}finally{Math.random=old}
  },{id,rolls})
  const totals=()=>page.locator('tfoot th:not(:first-child)').evaluateAll(nums=>nums.map(n=>Number(n.textContent)))
  await tick(40)
  await shot('room')
  assert.equal(await page.locator('#hints').count(),0)
  await click('exchange')
  await click('start',[6,6,3,1])
  await tick(900)
  await shot('seats')
  await tick(2499)
  assert.equal(await phase(),'ranking')
  await tick(2)
  assert.equal(await phase(),'seating')
  await click('roll',[5,1])
  await tick(900);await tick(2499)
  assert.equal(await phase(),'ranking')
  await tick(2)
  assert.equal(await phase(),'washing')
  await tick(250)
  await page.mouse.move(234,196)
  await page.mouse.down()
  await page.mouse.move(565,169,{steps:7});await tick(460)
  await page.mouse.move(340,241,{steps:6});await tick(530)
  await page.mouse.up()
  await shot('wash')
  await click('washOK')
  await tick(1500)
  assert.equal(await phase(),'washing')
  await tick(1500)
  assert.equal(await phase(),'stacking')
  await tick(670)
  await shot('stack')
  await tick(890)
  assert.equal(await phase(),'roll')
  await click('score')
  assert.deepEqual(await totals(),[0,0,0,0])
  await click('ok')
  await page.evaluate(()=>{
    let seed=1
    Math.random=()=> (seed=(Math.imul(1664525,seed)+1013904223)>>>0)/2**32
  })
  await click('roll',[1,1])
  await tick(1020)
  assert.match(await page.locator('#say').textContent(),/红 1.*蓝 1.*2 点，右家第 2 墩/)
  await shot('pair')
  const landed=await dicePixels()
  await tick(1250);await tick(221)
  const shrinking=await dicePixels()
  await tick(439)
  const docked=await dicePixels()
  for(const i of [0,1])assert.ok(landed[i]>shrinking[i]&&shrinking[i]>docked[i]&&docked[i]>28)
  assert.equal(await phase(),'dealing')
  await shot('wall')
  await tick(1700)
  await shot('packets')
  await tick(1050)
  await shot('jump')
  await tick(1500)
  assert.equal(await phase(),'turn')
  assert.ok(await page.locator('#restart').isHidden())
  await click('restart')
  assert.equal(await phase(),'turn')
  await click('info')
  assert.ok(await page.locator('#examples').isHidden())
  await click('ok')
  await shot('four')
  assert.match(await page.locator('#say').textContent(),/建议/)
  assert.ok(await page.locator('#suggestion').isVisible()||await page.locator('#choices button').count()>0)
  assert.ok((await dicePixels()).every(n=>n>28))
  await click('audio')
  // Drive the four hands through actual buttons and keyboard, no private game API.
  await page.evaluate(()=>{
    const realTimeout=window.setTimeout
    window.setTimeout=(fn,ms,...args)=>realTimeout(fn,Math.min(ms,5),...args)
    let seed=1244
    Math.random=()=> (seed=(Math.imul(1664525,seed)+1013904223)>>>0)/2**32
  })
  for(let hand=1;hand<=4;hand++){
    assert.equal(await page.locator('#round').textContent(),hand+' / 4 局')
    for(let i=0;i<290;i++){
      const state=await page.evaluate(()=>{
        const phase=document.querySelector('#stage').dataset.phase
        if(phase==='washing')document.querySelector('#washOK').click()
        if(phase==='roll')document.querySelector('#roll').click()
        if(phase==='turn'||phase==='claim'){
          const b=document.querySelector('.hu')||document.querySelector('.pass')
          if(b)b.click()
          else{
            const press=key=>document.body.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true}))
            press('ArrowLeft');press('Enter')
          }
        }
        return phase
      })
      if(state==='over')break
      assert.ok(!['exchange','lobby','ranking','seating'].includes(state),state)
      await tick(8)
    }
    assert.equal(await phase(),'over')
    assert.equal(await page.locator('tbody tr').count(),hand)
    const sums=await totals()
    assert.ok(sums.every(n=>n%5===0))
    assert.equal(sums.reduce((x,y)=>x+y),0)
    assert.deepEqual(sums,await page.locator('tbody tr').evaluateAll(rows=>[1,2,3,4].map(i=>rows.reduce((s,r)=>s+Number(r.cells[i].textContent),0))))
    assert.equal(await page.locator('#ok').textContent(),hand===4?'回到开桌':'下一局')
    console.log('hand',hand,sums)
    if(hand===4)await shot('scores')
    await click('ok')
  }
  assert.equal(await phase(),'lobby')
  assert.equal(await page.locator('#hints').count(),0)
  await page.locator('[data-actor=min]').evaluate(button=>button.click())
  await click('exchange')
  await click('start',[2,6,4,5])
  for(let i=0;i<16&&await phase()!=='exchange';i++){
    if(await phase()==='washing')await click('washOK')
    await tick(50)
  }
  assert.equal(await phase(),'exchange')
  assert.match(await page.locator('#player').textContent(),/^民心/)
  assert.match(await page.locator('.name').first().textContent(),/^瑶瑶庄/)
  assert.doesNotMatch(await page.locator('#seats').textContent(),/[东南西北]/)
  await tick(1100)
  await shot('north-seat')
  await click('score')
  assert.deepEqual(await page.locator('thead th').allTextContents(),['局次','民心','瑶瑶','杰哥','倩倩'])
  assert.doesNotMatch(await page.locator('#content').textContent(),/[东南西北]/)
  assert.deepEqual(errors,[])
  assert.deepEqual(network,[])
  console.log('four seats, both settings, four hands, offline OK')
}finally{await browser.close()}
