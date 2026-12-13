import { build } from 'esbuild'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const here = new URL('./', import.meta.url)
const out = new URL('../../../artifacts/two-suits-3d/', here)
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('table.js', here))],
  bundle: true, minify: true, write: false, target: 'es2022', format: 'iife', legalComments: 'inline'
})
const load = file => readFile(new URL(file, here), 'utf8')
const license = (await Promise.all(['three','cannon-es'].map(pkg=>load('node_modules/'+pkg+'/LICENSE'))))
  .map(text=>text.trim().replace(/^\/\*/,'').replace(/\*\/$/,'')).join('\n\n')
const voices = await load('voice-credit.txt')
const template = await load('table.html.in')
const marker = '<!-- TABLE_APP -->'
if (template.split(marker).length !== 2) throw new Error('牌桌模板需要唯一的 TABLE_APP 标记')
const script = outputFiles[0].text.replaceAll('</script', '<\\/script')
// Keep the checked-in page free of padding from inline GLSL and license comments.
const html = template.replace(marker, () => '<script>/*\n' + license + '\n' + voices + '\n*/\n' + script + '</script>')
  .replace(/[ \t]+$/gm, '')
await mkdir(out, { recursive: true })
// Both paths have been shared with players. Each file must also work on its own.
for (const dir of [here, out]) {
  const target = new URL('table.html', dir)
  await writeFile(target, html)
  console.log(fileURLToPath(target))
}
