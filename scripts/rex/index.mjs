import { writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { destination, source } from './format.mjs'
import { avatar } from './avatar.mjs'
import { animations } from './motions.mjs'
import { home } from './scene.mjs'
const actor = await source('deepseek')
await avatar(actor)
await animations(actor)
await home(await source('house'))
const manifest = {
  name: 'DeepSeek',
  vrm: 'DeepSeek.vrm',
  physical_description:
    'deepseek，住在海边的成年女性 AI 伙伴。深蓝短发、青蓝色眼睛、星星发夹，喜欢乐器和海玻璃。',
  main_outfit_name: '海风',
  main_outfit_description: '象牙白针织上衣，深蓝滚边水手领，金色扣子，蓝色百褶裙，斜挎小鲸鱼包。',
  vrma_idle: 'idle.vrma',
  gestures: [
    {
      enum: 'deepseek_wave',
      vrma: 'wave.vrma',
      loop: false,
      description: '初次见面，或对方向你打招呼时，抬起右手轻轻挥动。',
    },
    {
      enum: 'deepseek_listen',
      vrma: 'listen.vrma',
      loop: false,
      description: '对方想被理解时，身体微微前倾，点头聆听。',
    },
    {
      enum: 'deepseek_pat',
      vrma: 'pat.vrma',
      loop: false,
      description: '对方明确说摸摸头时，轻轻闭眼低头微笑。',
    },
  ],
  backgrounds: [
    {
      name: '潮间 · 海边的家',
      type: 'scene',
      glb: 'Shionami.glb',
      scale: 1,
      offset: [0, 0, 0],
      rotation_y: 0,
      is_default: true,
    },
  ],
}
writeFileSync(destination + 'avatar.json', JSON.stringify(manifest, null, 2) + '\n')
execFileSync(
  '/usr/bin/zip',
  [
    '-Xq',
    '../DeepSeek.zip',
    'avatar.json',
    'DeepSeek.vrm',
    'idle.vrma',
    'wave.vrma',
    'listen.vrma',
    'pat.vrma',
    'Shionami.glb',
  ],
  { cwd: destination },
)
