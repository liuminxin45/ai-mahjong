import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {fileURLToPath} from 'node:url'
const out=new URL('../../../artifacts/two-suits-3d/',import.meta.url)
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  const p=await browser.newPage({viewport:{width:844,height:390},hasTouch:true})
  const errors=[]
  p.on('pageerror',e=>{console.error(e);errors.push(e.message)})
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  const start=new Date('2026-12-13T00:00:00Z')
  await p.clock.install({time:start})
  await p.clock.pauseAt(new Date(+start+1000))
  await p.goto(new URL('table.html',import.meta.url).href)
  const tick=ms=>p.clock.fastForward(ms)
  const click=selector=>p.locator(selector).evaluate(el=>el.click())
  const phase=()=>p.locator('#stage').getAttribute('data-phase')
  const effect=name=>p.locator('#stage').getAttribute('data-'+name)
  const text=s=>p.locator(s).textContent()
  const shot=async name=>{
    await p.screenshot({path:fileURLToPath(new URL(name+'.png',out))})
    console.log(name)
  }
  const sample=async id=>{await click('#info');await click('[data-case='+id+']');await tick(140)}
  const buttons=()=>p.locator('#choices button:visible').allTextContents()
  const until=async (state,limit=20,step=205)=>{
    for(let i=0;i<limit&&await phase()!==state;i++)await tick(step)
    assert.equal(await phase(),state)
  }
  const totals=()=>p.locator('tfoot th:not(:first-child)').allTextContents()
  async function privateHand(){
    assert.equal(await effect('coins'),null)
    assert.equal(await p.locator('[data-reward]').count(),0)
    assert.equal(await effect('victory'),null)
    assert.ok(await p.locator('#skip').isHidden())
    for(const label of await p.locator('#seats .name,#player,#tip').allTextContents()){
      assert.doesNotMatch(label,/[东南西北]|[+−-]\d|\d+\s*[枚分番]/)
    }
    await click('#score')
    const board=await text('#content')
    assert.match(board,/本局结束后公布分数/)
    assert.doesNotMatch(board,/[东南西北]|[+−-]\d|接炮|杠开/)
    assert.deepEqual((await totals()).map(Number),[0,0,0,0])
    assert.equal(await p.locator('#content tbody tr,#content details').count(),0)
    await click('#ok')
  }
  async function skipToBill(expected){
    assert.equal(await phase(),'payout')
    assert.ok(await p.locator('#score').isHidden())
    assert.ok(await p.locator('#skip').isVisible())
    await click('#skip')
    assert.equal(await phase(),'over')
    assert.ok(await p.locator('#sheet').isVisible())
    assert.ok(await p.locator('#skip').isHidden())
    assert.doesNotMatch(await text('#content'),/[东南西北]|本局结束后公布分数/)
    const scores=(await totals()).map(Number)
    assert.deepEqual(scores,expected)
    assert.equal(scores.reduce((sum,n)=>sum+n),0)
    await click('#back')
  }
  const nine=async()=>{
    await sample('mid')
    assert.deepEqual(await buttons(),[])
    assert.match(await text('#say'),/建议打九条/)
    assert.equal(await p.locator('#suggestion').getAttribute('data-tile'),'9s')
    await p.keyboard.press('ArrowLeft');await p.keyboard.press('Enter')
    await until('claim')
    assert.match(await text('#say'),/九筒/)
    assert.deepEqual(await buttons(),['过','胡'])
    assert.ok(await p.locator('#suggestion').isHidden())
  }
  // A visible action must be tappable. The recommendation and the tile
  // marker also need their own space on a narrow landscape screen.
  async function checkLayout(){
    const boxes=await p.locator('.name:visible,#say:visible,#suggestion:visible,#choices button:visible').evaluateAll(els=>
      els.map(el=>{
        const {left,right,top,bottom}=el.getBoundingClientRect()
        const hit=document.elementFromPoint((left+right)/2,(top+bottom)/2)
        return {label:el.id||el.textContent,left,right,top,bottom,
          accessible:!el.matches('button')||(!el.disabled&&el.contains(hit))}
      }))
    const {width,height}=p.viewportSize()
    assert.ok(boxes.some(b=>b.label==='say'))
    for(const [i,b] of boxes.entries()){
      assert.ok(b.left>=0&&b.right<=width&&b.top>=0&&b.bottom<=height,b.label+' outside viewport')
      assert.ok(b.accessible,b.label+' cannot receive taps')
      for(const a of boxes.slice(0,i)){
        assert.ok(a.left>=b.right||b.left>=a.right||a.top>=b.bottom||b.top>=a.bottom,
          a.label+' overlaps '+b.label)
      }
    }
  }
  await tick(100)
  await nine()
  await click('.hu')
  await tick(550)
  assert.ok(await p.locator('.stamp[data-seat="0"]').isVisible())
  await privateHand()
  await until('payout',48,700)
  await skipToBill([5,-35,10,20])
  await sample('open')
  assert.deepEqual(await buttons(),['暗杠'])
  await click('.kong')
  await until('turn')
  assert.deepEqual(await buttons(),['杠开'])
  await click('.hu')
  await privateHand()
  await until('payout',90,700)
  assert.equal(await effect('victory'),'杠开')
  await tick(1220)
  assert.equal(await p.locator('[data-reward="40"]').count(),1)
  assert.match(await text('#tip'),/单家 40 分/)
  await tick(1210)
  assert.equal(await p.locator('[data-reward]').count(),0)
  assert.equal(await effect('coins'),'24')
  assert.match(await text('#tip'),/24 枚/)
  await tick(615);await shot('chips-push')
  await tick(625);await shot('chips-middle')
  await tick(555);await shot('chips-take')
  assert.equal(await effect('coins'),'24')
  await skipToBill([120,-20,-50,-50])
  await p.setViewportSize({width:648,height:390})
  await tick(170)
  await nine()
  await tick(110)
  await checkLayout()
  await shot('narrow-win')
  await click('.pass')
  await until('claim')
  assert.match(await text('#say'),/五条/)
  assert.deepEqual(await buttons(),['过','碰'])
  await tick(110)
  await checkLayout()
  await shot('narrow-pong')
  await click('.pong')
  await until('turn')
  await tick(170)
  assert.deepEqual(await buttons(),[])
  assert.match(await text('#say'),/建议打/)
  assert.ok(await p.locator('#suggestion').isVisible())
  await checkLayout()
  await shot('narrow-suggestion')
  assert.deepEqual(errors,[])
  console.log('guided claims, pass to pong, narrow layout, private scores, 24 chips and skip OK')
}finally{await browser.close()}
