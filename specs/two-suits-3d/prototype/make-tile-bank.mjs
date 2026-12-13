// Build-only. Place the six verified MP3s from public/audio/recorded/tstudio/
// in the input directory, next to public/audio/manifest.json one level above
// (or pass its path as the second argument). The game needs neither FFmpeg
// nor a server. See wash-audio.js for source, credit and usage conditions.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'

const [dir,manifestPath]=process.argv.slice(2)
const manifest=JSON.parse(readFileSync(manifestPath??join(dir,'..','manifest.json')))
const rate=24000
const bank={rate}
for(const [id,seconds] of Object.entries({shuffle:2.4,dice:.34,'tile-1':.16,'tile-2':.22,'tile-3':.2,'tile-4':.2})){
  const file=join(dir,id+'.mp3')
  const expected=manifest.files['recorded/tstudio/'+id+'.mp3']
  assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'),expected.sha256,id)
  const bytes=execFileSync('ffmpeg',['-loglevel','error','-i',file,'-t',String(seconds),'-ar',String(rate),'-ac','1','-f','s16le','-'])
  bank[id]=bytes.toString('base64')
}
writeFileSync(new URL('tile-bank.json',import.meta.url),JSON.stringify(bank,null,2)+'\n')
