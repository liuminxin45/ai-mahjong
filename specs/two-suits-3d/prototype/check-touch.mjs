// Run after rebuilding table.html: node specs/two-suits-3d/prototype/check-touch.mjs
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import sharp from 'sharp'

const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try {
  const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  const start=new Date(2026,11,13,10)
  await page.clock.install({time:start})
  await page.clock.pauseAt(new Date(+start+1000))
  await page.goto(new URL('table.html',import.meta.url).href)
  await page.clock.fastForward(40)
  // Chromium supplies the real primary and non-primary pointer IDs.
  const input=await page.context().newCDPSession(page)
  const touch=(type,touchPoints=[])=>input.send('Input.dispatchTouchEvent',{type,touchPoints})
  const left={id:1,x:304,y:189},right={id:2,x:541,y:189}
  const moved=[{...left,x:389,y:222},{...right,x:452,y:154}]
  const click=id=>page.evaluate(key=>document.getElementById(key).click(),id)
  await page.evaluate(()=>{
    document.querySelector('[data-mode=solo]').click()
    window.contacts=[]
    document.getElementById('table').addEventListener('pointerdown',e=>{
      window.contacts.push({id:e.pointerId,primary:e.isPrimary})
    })
  })
  await click('audio')
  async function begin(){
    if(await page.locator('#stage').getAttribute('data-phase')==='washing'){
      await click('info')
      await click('back')
    }
    await click('start')
    assert.equal(await page.locator('#stage').getAttribute('data-phase'),'washing')
    await page.clock.fastForward(160)
  }
  async function down(){
    await page.evaluate(()=>{window.contacts=[]})
    await touch('touchStart',[left,right])
    const pointers=await page.evaluate(()=>window.contacts)
    assert.deepEqual(pointers.map(p=>p.primary),[true,false])
    return pointers
  }
  // Same clock, same initial layout, same NPC inputs. Compare the tiles only.
  const capture=async()=>{
    await page.clock.fastForward(160)
    const png=await page.screenshot({clip:{x:236,y:96,width:372,height:168}})
    return sharp(png).removeAlpha().raw().toBuffer()
  }
  const difference=(a,b)=>{
    let pixels=0
    for(let i=0;i<a.length;i+=3)if(Math.abs(a[i]-b[i])>25)pixels++
    return pixels
  }
  await begin()
  const idle=await capture()
  await begin()
  await down()
  assert.ok(difference(idle,await capture())<100,'两指落下时不能跨桌扫牌')
  await touch('touchEnd')
  await begin()
  const [first,second]=await down()
  await page.evaluate(id=>{
    document.getElementById('table').dispatchEvent(new PointerEvent('pointercancel',{pointerId:id}))
  },first.id)
  const captured=id=>page.evaluate(n=>document.getElementById('table').hasPointerCapture(n),id)
  assert.equal(await captured(first.id),false)
  assert.equal(await captured(second.id),true)
  await touch('touchMove',moved)
  const one=await capture()
  assert.ok(difference(idle,one)>300,'主指取消后副指仍须独立推牌')
  await touch('touchCancel')
  await begin()
  const pair=await down()
  await touch('touchMove',moved)
  const both=await capture()
  assert.ok(difference(one,both)>300,'双指推牌结果应与只移动副指不同')
  await click('washOK')
  assert.ok(await page.locator('#washOK').isDisabled())
  for(const p of pair)assert.equal(await captured(p.id),false)
  await begin()
  await touch('touchMove',[left,right])
  assert.ok(difference(idle,await capture())<100,'重开后不能续接旧手势')
  await touch('touchEnd')
  assert.deepEqual(errors,[])
  console.log('双指搓牌通过',{secondary:difference(idle,one),both:difference(one,both)})
} finally {
  await browser.close()
}
