import { build } from 'esbuild'
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { buildWeb } from './web-build.mjs'
const {out,version}=await buildWeb()
await build({entryPoints:[fileURLToPath(new URL('./host-cli.js',import.meta.url))],
  platform:'node',target:'node22',format:'cjs',bundle:true,outfile:out+'/../host.cjs',
  external:['bufferutil','utf-8-validate'],legalComments:'inline'})
if(process.platform==='win32'){
  for(const [name,flags] of [['开局域网桌','--lan'],['开公网桌','--lan --public']]){
    const cmd=['@echo off','chcp 65001 >nul','setlocal',
      'set "NODE='+process.execPath+'"','if not exist "%NODE%" set "NODE=node.exe"',
      '"%NODE%" "%~dp0host.cjs" --open '+flags,
      'if errorlevel 1 pause',''].join('\r\n')
    await writeFile(out+'/../'+name+'.cmd',cmd)
  }
}
console.log('好友桌',version,out)
