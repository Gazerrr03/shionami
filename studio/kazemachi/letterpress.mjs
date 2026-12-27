// A physical prop in the summer short. Both faces come from the same
// postcard press and cancellation as the player uses inside the post office.
import { build } from 'vite'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const root = fileURLToPath(new URL('../../',import.meta.url))
const folder = join(root,'.work/kaze/summer/art')
const bundle = await build({
  configFile:false, envFile:false, publicDir:false, logLevel:'error',
  build:{write:false,lib:{entry:join(root,'studio/engine/city-letters.mjs'),
    formats:['iife'],name:'Press',fileName:'letters'}}
})
const [{output}]=[bundle].flat()
await mkdir(folder,{recursive:true})
let browser
try {
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-gpu','--mute-audio']})
  const page=await browser.newPage()
  await page.addScriptTag({content:output.find(m=>m.type==='chunk').code})
  const cards = await page.evaluate(async () => {
    const {frame} = globalThis.Press
    const paper=document.createElement('canvas')
    paper.width=2048
    paper.height=1366
    await document.fonts.ready
    const result={}
    for (const [name,branch,words,stamped] of [
      ['ticket',0,'七月七日、風待町で。',true],
      ['blank',2,'',false],
      ['message',2,'来年も、ふたりで。',false],
      ['letter',2,'来年も、ふたりで。',true]
    ]) {
      frame(paper,branch,null,words,23510,stamped)
      result[name]=paper.toDataURL('image/png').split(',')[1]
    }
    return result
  })
  for (const [key,raw] of Object.entries(cards)) {
    const card=Buffer.from(raw,'base64')
    if (card.length<35000) throw Error('Incomplete impression')
    await writeFile(join(folder,key+'.png'),card)
    console.log(key,card.length)
  }
} finally {
  await browser?.close()
}
