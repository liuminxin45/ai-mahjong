// Observe the actual ink in the bundled canvas texture, not DOM attributes.
// A player's position is fixed at the near rail through every camera change.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'

const out=new URL('../../../artifacts/two-suits-3d/',import.meta.url)
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>{
    const proto=CanvasRenderingContext2D.prototype,print=proto.fillText
    window.ink=[]
    proto.fillText=function(text,...args){
      if(/^[东南西北]$/.test(text)&&this.canvas.width>=1024){
        const {e,f}=this.getTransform()
        const dx=e-this.canvas.width/2,dz=f-this.canvas.height/2
        const seat=Math.abs(dx)>Math.abs(dz)?(dx>0?1:3):(dz>0?0:2)
        window.ink[seat]=text
      }
      return print.call(this,text,...args)
    }
  })
  const t=new Date('2026-12-13T05:00:00Z')
  await page.clock.install({time:t})
  await page.clock.pauseAt(new Date(+t+1000))
  const click=id=>page.locator('#'+id).evaluate(b=>b.click())
  const tick=ms=>page.clock.fastForward(ms)
  const printed=()=>page.evaluate(()=>window.ink.join(''))
  for(const [idx,key] of ['东南西北','南西北东','西北东南','北东南西'].entries()){
    await page.goto(new URL('table.html',import.meta.url).href)
    await tick(180)
    assert.equal(await printed(),'')
    await page.evaluate(idx=>{
      const roll=[6,5,4,3]
      roll.unshift(...roll.splice(idx,1))
      const rand=Math.random
      Math.random=()=>roll.length?(roll.shift()-.5)/6:rand()
      try{document.querySelector('#start').click()}finally{Math.random=rand}
    },idx)
    await tick(1000)
    await tick(2501)
    await tick(90)
    assert.equal(await printed(),key)
    await click('washOK')
    await tick(4100)
    await tick(1650)
    if(!idx)await click('roll')
    else await tick(1200)
    await tick(1430)
    await tick(1410)
    await tick(5200)
    assert.equal(await page.locator('#stage').getAttribute('data-phase'),'exchange')
    assert.equal(await printed(),key)
    assert.doesNotMatch(await page.locator('#seats').textContent(),/[东南西北]/)
    assert.doesNotMatch(await page.locator('#player').textContent(),/[东南西北]/)
    const box=await page.locator('#swapBar').boundingBox()
    assert.ok(box.x>0&&box.x+box.width<402,'换牌按钮应在近侧桌印左侧')
    await click('view')
    await tick(600)
    assert.equal(await printed(),key)
    if(idx===1)await page.screenshot({path:fileURLToPath(new URL('south-seat.png',out))})
    await click('score')
    assert.doesNotMatch(await page.locator('#content').textContent(),/[东南西北]/)
    console.log('本人、右家、对家、左家',key)
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}
