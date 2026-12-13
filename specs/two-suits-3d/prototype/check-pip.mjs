// One-frame WebGL check. Render real river meshes with normal depth testing
// and compare them with the same printed faces unobstructed by their own ivory.
import { chromium } from 'playwright'
import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const root = fileURLToPath(new URL('./', import.meta.url))
const source = await readFile(new URL('scene.js', import.meta.url), 'utf8')
const camera = source.match(/camera\s*=\s*(new T\.PerspectiveCamera\([^)]+\))/)?.[1]
assert.ok(camera, '无法读取牌桌相机配置')
const bundle = await build({
  stdin: {
    contents: source + '\nwindow.pipScene = {T, piece, print, targets, camera: ' + camera + '}',
    resolveDir: root, sourcefile: 'scene.js'
  },
  bundle:true, write:false, format:'iife', minify:true
})

const browser = await chromium.launch({args:['--enable-unsafe-swiftshader']})
try {
  const page = await browser.newPage()
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  const report = await page.evaluate(() => {
    const {T, piece, print, targets, camera} = window.pipScene
    const scene = new T.Scene()
    const renderer = new T.WebGLRenderer({antialias:true})
    const gl = renderer.getContext()
    scene.background = new T.Color(0x092237)
    scene.add(new T.HemisphereLight(0xfff8ef,0x889fbd,1.83))
    const sun = new T.DirectionalLight(0xffefd6,1.65)
    sun.position.set(-6,11,5)
    scene.add(sun)
    const rivers = Array.from({length:4}, () => Array.from({length:5}, () => ({tile:'1p'})))
    const positions = targets({hands:[[],[],[],[]],wall:[],rivers,winners:[],meldsBySeat:[]},[],2)
    const material = print('1p')
    if (!material.depthTest) throw Error('仍应让前景物体正常遮挡牌面')
    const art = material.map.image
    const pixels = art.getContext('2d').getImageData(0,0,art.width,art.height).data
    for (let degree = 0; degree < 360; degree++) {
      const angle = degree*Math.PI/180
      const x = Math.floor(art.width/2+93*Math.cos(angle))
      const y = Math.floor(art.height/2+93*Math.sin(angle))
      const i = (y*art.width+x)*4
      if (pixels[i+3] < 240 || pixels[i+2] <= pixels[i]+12) throw Error('原始一筒纹理外圈缺口 '+degree+'°')
    }
    for (const t of rivers.flat()) {
      const node = piece()
      const {pos,rot,s} = positions.get(t)
      node.position.copy(pos)
      node.quaternion.copy(rot)
      node.scale.setScalar(s)
      node.userData.art.material = material
      scene.add(node)
    }
    function frame() {
      renderer.render(scene,camera)
      const {width,height} = renderer.domElement
      const pixels = new Uint8Array(width*height*4)
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
      return pixels
    }
    const rows = []
    for (const [w,h,angle] of [[844,390,51],[667,375,51],[844,390,65]]) {
      renderer.setSize(w,h)
      const a = angle*Math.PI/180
      const dist = (19.9+(angle-51)*.25)*Math.max(1,1.68/(w/h))
      camera.position.set(0,Math.sin(a)*dist,Math.cos(a)*dist+.19)
      camera.lookAt(0,0,.19)
      camera.aspect = w/h
      camera.updateProjectionMatrix()
      const rendered = frame()
      material.depthTest = false
      const reference = frame()
      material.depthTest = true
      let ring = 0, missing = 0
      for (let i = 0; i < reference.length; i += 4) {
        if (reference[i+2] <= reference[i]+12 || reference[i+2] < 85) continue
        ring++
        if (rendered[i] > reference[i]+30) missing++
      }
      rows.push({w,h,angle,ring,missing})
    }
    renderer.dispose()
    return rows
  })
  console.table(report)
  for (const {ring,missing} of report) {
    assert.ok(ring > 200, '未检测到一筒外圈')
    assert.equal(missing,0,'牌体遮住一筒外圈')
  }
} finally {
  await browser.close()
}
