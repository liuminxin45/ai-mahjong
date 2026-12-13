import { chromium } from 'playwright'
import assert from 'node:assert/strict'

const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try {
  const p=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,reducedMotion:'reduce'})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.goto(new URL('table.html',import.meta.url).href)
  const text=(id,hasText)=>p.locator(id,{hasText}).waitFor()
  const sample=async key=>{
    await p.locator('#info').tap()
    await p.locator('[data-case='+key+']').tap()
  }
  const tile=x=>p.touchscreen.tap(x,314)
  const marker=p.locator('#suggestion')
  assert.equal(await p.locator('#hints,[data-case="manual"],#clockBar').count(),0)
  assert.deepEqual(await p.locator('#room [role="switch"]').evaluateAll(els=>els.map(el=>el.id)),['exchange'])
  await p.locator('#info').tap()
  assert.doesNotMatch(await p.locator('#sheet').textContent(),/自行判断|关闭提示|开启提示|等一下|诈胡/)
  await p.locator('#ok').tap()
  await sample('mid')
  const suggested=async()=>{
    await text('#say','建议打九条')
    await text('#tip','听 三筒、六筒、九筒')
    await marker.waitFor()
    assert.equal(await marker.getAttribute('data-tile'),'9s')
    const box=await marker.boundingBox()
    assert.ok(Math.abs(box.x+box.width/2-711)<22 && box.y+box.height<314)
  }
  await suggested()
  await tile(600)
  await text('#say','打五条？')
  assert.ok(await marker.isHidden())
  assert.equal(await p.locator('#tip').textContent(),'')
  await p.touchscreen.tap(427,161)
  await suggested()
  await tile(711)
  await text('#say','打九条？')
  await text('#tip','听 三筒、六筒、九筒')
  assert.ok(await marker.isHidden())
  await tile(711)
  await text('#choices','胡')
  assert.ok(await marker.isHidden())
  // The player keeps the claim until they act, even beyond the old timeout.
  await p.waitForTimeout(2700)
  const actions=()=>p.locator('#choices button').allTextContents()
  assert.deepEqual(await actions(),['过','胡'])
  await p.locator('.pass').tap()
  await text('#choices','碰')
  assert.deepEqual(await actions(),['过','碰'])
  await sample('open')
  await text('#say','建议暗杠')
  assert.ok(await marker.isHidden())
  for(const key of ['earth','heaven']){
    await sample(key)
    await p.locator('#roll').tap()
    await text('#direction','给右家')
    await tile(138);await tile(181);await tile(223)
    await p.locator('#swap').tap()
    if(key==='earth'){
      await text('#say','建议打七筒')
      assert.equal(await marker.getAttribute('data-tile'),'7p')
    }else{
      await text('#say','建议天胡')
      await text('#choices','天胡')
      assert.ok(await marker.isHidden())
    }
  }
  assert.deepEqual(errors,[])
  console.log('固定提示、选牌、取消、听牌、过胡与教学动作通过')
}finally{await browser.close()}
