import { createServer } from 'vite'
import { chromium } from 'playwright-core'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'
const work = process.argv[2] ?? '.work/deepseek-strands'
const server = await createServer({server:{host:'127.0.0.1',port:0}, logLevel:'error'})
await server.listen()
const browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist']})
try {
  const page = await browser.newPage()
  page.on('pageerror',console.error)
  page.on('console',msg=>{if(msg.type()==='error') console.warn(msg.text())})
  await page.route('**/tests/browser/space.html',r=>r.fulfill({contentType:'text/html',body:'<canvas></canvas>'}))
  await page.route('**/DeepSeek-Body-V5.glb',r=>r.fulfill({path:join(work,'DeepSeek-Body-V5.glb')}))
  await page.route('**/assembled/DeepSeek.glb',r=>r.fulfill({path:'output/quest3/deepseek/tripo/assembled/DeepSeek.glb'}))
  await page.goto(server.resolvedUrls.local[0]+'tests/browser/space.html')
  const drafts = process.argv.includes('--drafts')
    ? JSON.parse(await readFile(process.argv[process.argv.indexOf('--drafts')+1],'utf8')).slice(-3) : []
  await page.evaluate(async ({work,drafts})=>{
    const { createReview } = await import('/studio/quest3/deepseek/hair/shots.ts')
    window.shot = await createReview('/'+work+'/DeepSeek-Body-V5.glb',drafts)
  }, {work,drafts})
  async function render(mode,index,filename) {
    const url = await page.evaluate(([mode,index])=>window.shot(mode,index),[mode,index])
    await writeFile(join(work,filename),Buffer.from(url.split(',')[1],'base64'))
  }
  await render('views',0,'Views.png')
  await render('rear',0,'Layers.png')
  if (process.argv.includes('--film')) {
    await mkdir(join(work,'frames'),{recursive:true})
    for(let i=0;i<288;i++) await render('film',i,'frames/'+i+'.jpg')
  }
} finally {
  await browser.close()
  await server.close()
}
