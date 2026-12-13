import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here=fileURLToPath(new URL('./',import.meta.url))
const output=resolve(here,'../../../artifacts/two-suits-3d/web')
const load=name=>readFile(join(here,name),'utf8')
const digest=text=>createHash('sha256').update(text).digest('hex')

// Each extra entry gives esbuild a boundary while keeping its tree shaking.
// The tiny re-export entries are build aids. Only the chunks used by table.js
// ship to the browser. Keep the tile bank's JSON import attribute identical.
const split={
  three:"export { Vector3 } from 'three'",
  physics:"export { World } from 'cannon-es'",
  voices:"export { default } from './voice-bank.json'",
  tiles:"import bank from './tile-bank.json' with {type:'json'}; export default bank",
  rules:"export { shanten } from '../../../src/engine/index.ts'"
}

async function modules(entry){
  const entryPoints={game:entry}
  for(const key of Object.keys(split))entryPoints[key]='split:'+key
  const {outputFiles,metafile}=await build({
    absWorkingDir:here,entryPoints,outdir:'bundle',entryNames:'[name]',chunkNames:'part.[hash]',
    format:'esm',target:'es2022',splitting:true,bundle:true,minify:true,write:false,metafile:true,
    legalComments:'inline',plugins:[{name:'table-boundaries',setup(b){
      b.onResolve({filter:/^split:/},a=>({path:a.path.slice(6),namespace:'split'}))
      b.onLoad({filter:/.*/,namespace:'split'},a=>({contents:split[a.path],resolveDir:here}))
    }}]
  })
  const files=new Map(outputFiles.map(f=>[basename(f.path),f.text]))
  const result={}
  let game=files.get('game.js')
  for(const name of Object.keys(split)){
    const imports=metafile.outputs['bundle/'+name+'.js'].imports
    if(imports.length!==1||metafile.outputs[imports[0].path].imports.length)
      throw Error('Unexpected web module boundary: '+name)
    const file=basename(imports[0].path)
    const specifier=JSON.stringify('./'+file)
    if(!game.includes(specifier))throw Error('Missing web module: '+name)
    // Keep the application bytes stable even if a sound bank alone changes.
    game=game.replaceAll(specifier,JSON.stringify('table/'+name))
    result[name]=files.get(file)
  }
  if(game.includes('./part.'))throw Error('Unmapped web dependency')
  for(const [name,path] of [['three','node_modules/three/LICENSE'],['physics','node_modules/cannon-es/LICENSE'],['voices','voice-credit.txt']]){
    const notice=(await load(path)).trim().replaceAll('*/','* /')
    result[name]='/*\n'+notice+'\n*/\n'+result[name]
  }
  return {...result,game}
}

const register=`<script>
if (isSecureContext && 'serviceWorker' in navigator) {
  // Fetch only after the initial module graph is already in the HTTP cache.
  // A new worker takes over future requests. Never reload a running hand.
  addEventListener('load', async () => {
    try {
      const url = new URL('./sw.js', location.href)
      const reg = await navigator.serviceWorker.getRegistration()
      if (reg?.active?.scriptURL === url.href) await reg.update()
      else await navigator.serviceWorker.register(url, {updateViaCache:'none'})
    } catch { /* Offline or storage disabled. The open table keeps running. */ }
  }, {once:true})
}
</script>`

export async function buildWeb(out=output,entry='table.js'){
  const [js,template,worker]=await Promise.all([modules(entry),load('table.html.in'),load('web-worker.js')])
  const assets={},imports={},preload=[]
  await mkdir(join(out,'assets'),{recursive:true})
  for(const [name,source] of Object.entries(js)){
    const hash=digest(source)
    const file='assets/'+name+'.'+hash.slice(0,20)+'.js'
    const integrity='sha256-'+Buffer.from(hash,'hex').toString('base64')
    assets[file]=hash
    imports['table/'+name]='./'+file
    preload.push('<link rel="modulepreload" href="./'+file+'" integrity="'+integrity+'">')
    await writeFile(join(out,file),source)
  }
  const marker='<!-- TABLE_APP -->'
  if(template.split(marker).length!==2)throw Error('Expected one TABLE_APP marker')
  const version=digest(template+worker+register+JSON.stringify(assets)).slice(0,20)
  const head=[
    '<meta name="table-version" content="'+version+'">',
    '<link rel="icon" href="data:,">',
    '<script type="importmap">'+JSON.stringify({imports})+'</script>',
    ...preload
  ].join('\n')
  const html=template.replace('</head>',head+'\n</head>')
    .replace(marker,register+'\n<script type="module" src="'+imports['table/game']+'"></script>')
  const files={...assets,'index.html':digest(html)}
  const manifest=JSON.stringify(files)
  const sw='const RELEASE='+JSON.stringify(digest(worker+manifest))+'\nconst FILES='+manifest+'\n'+worker
  // Never publish a pointer before the resources it refers to. Retain older
  // immutable files for slow clients still loading an earlier entry page.
  for(const [file,text] of [['index.html',html],['sw.js',sw]]){
    const target=join(out,file),tmp=target+'.'+process.pid+'.tmp'
    await writeFile(tmp,text)
    await rename(tmp,target)
  }
  return {out,version,files}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const {out,version,files}=await buildWeb()
  console.log('Web table',version,out)
  console.log(Object.keys(files).join('\n'))
}
