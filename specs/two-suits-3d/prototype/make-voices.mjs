// Optional asset preparation. The normal offline build uses the checked-in bank.
// Inputs are the two credited ChessCard recording sets, see voice-credit.txt.
// Usage: node make-voices.mjs path/to/recordings
import { writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

const dir=resolve(process.argv[2])
const settings={
  yao: ['woman',1.077,1.122,'highpass=f=160,treble=g=1.4:f=4200'],
  qian:['woman',.894,.952,'bass=g=2:f=330,treble=g=-1.6:f=4500'],
  jie: ['man',.856,.933,'bass=g=2.3:f=200,treble=g=-1.1:f=3400'],
  min: ['man',1.055,1.085,'highpass=f=110,treble=g=2:f=3600']
}
const bank={}
for(const [actor,[sex,pitch,tempo,eq]] of Object.entries(settings)){
  const files={pong:'action-peng',kong:'action-gang',concealed:'action-angang',hu:'action-hu',self:'action-zimo'}
  for(let n=1;n<=9;n++){
    files[n+'p']='card-tong'+n
    files[n+'s']='card-tiao'+n
  }
  files.pass=null
  const clips=bank[actor]={}
  for(const [key,source] of Object.entries(files)){
    const path=source?sex+'-'+source:sex==='man'?'male_buyao3':'female_buyao2'
    const audio=resolve(dir,path+'.mp3')
    const fx=['aresample=24000','apad=pad_dur=0.064','asetrate='+Math.round(24000*pitch),
      'aresample=24000','atempo='+(tempo/pitch),eq,'volume='+(source?-1:-3)+'dB']
    const data=execFileSync('ffmpeg',['-loglevel','error','-i',audio,'-af',fx.join(','),
      '-map_metadata','-1','-ac','1','-ar','24000','-b:a','56k','-f','mp3','pipe:1'])
    clips[key]=data.toString('base64')
  }
}
await writeFile(new URL('voice-bank.json',import.meta.url),JSON.stringify(bank,null,1)+'\n')
