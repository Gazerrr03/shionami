import {readFile,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {modes,promptFor} from './relationship.mjs'
const base = process.argv[2]
if (!base) throw Error('需要指定本地制作目录')
const output = resolve(base,'outputs')
const fromHere = name => readFile(new URL(name,import.meta.url),'utf8')
const inline = async (file, type) => 'data:'+type+';base64,'+await readFile(resolve(base,file),'base64')
const asset = async (frame,audio) => ({
  image:await inline('work/silver08b2/frames/'+frame+'.jpg','image/jpeg'),
  voice:await inline('outputs/'+audio+'.mp3','audio/mpeg')
})
const folder = 'outputs/白银-08C2-提督原声/'
const catalog = JSON.parse(await readFile(resolve(base,folder,'听选与出处.json'),'utf8'))
for(const clip of catalog.clips) clip.src = await inline(folder+clip.file, 'audio/mpeg')
const assets = {
  admiral: {image:await inline('work/silver08c2/admiral.jpg','image/jpeg'), catalog},
  guardian:await asset('Team0/0156','白银-08A5-陪你长大/25-送到教室门口'),
  partner:await asset('Sleep0/0157','白银-08B2-温柔日常/03-一起组队')
}
const relationship = await fromHere('relationship.mjs')
const examples = await fromHere('scenes.mjs')
const page = (await fromHere('index.html'))
  .replace(/^import .*from '.\/relationship.mjs'$/m,()=>relationship)
  .replace(/^import .*from '.\/scenes.mjs'$/m,()=>examples)
  .replace('const assets = null',()=> 'const assets = '+JSON.stringify(assets))
await writeFile(resolve(output,'白银-08C2-白银提督.html'),page)
for(const [id,profile] of Object.entries(modes)){
  await writeFile(resolve(output,'白银-08C2-'+profile.name+'.md'),promptFor(id)+'\n')
}
