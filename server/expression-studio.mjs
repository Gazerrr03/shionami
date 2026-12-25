import { obj, str } from '@earendil-works/pi-schema'
import { createHash } from 'node:crypto'
import { readFileSync, renameSync, writeFileSync, rmSync } from 'node:fs'
import { withoutAddress } from '../src/game/mate.mjs'
import { checkSkill, samplePerformance } from '../src/game/performance.mjs'
import { checkLibrary, repertoire } from '../src/game/expression-library.mjs'
import { routePerformance } from '../src/game/performance-router.mjs'
import examples from '../src/game/expression-samples.json' with { type: 'json' }

// A small model writes stage directions. Only this compiler can assign weights.
const palette = {
  睁大眼睛: ['eyes', .68], 眯眼: ['eyes', -.43], 垂眸: ['down', .48], 移开视线: ['avert', .36],
  抬眉: ['brow', .55], 蹙眉: ['brow', -.51], 弯眉: ['warm', .54], 微笑: ['smile', .64],
  脸红: ['blush', .53], 呆毛竖起: ['curl', .76], 呆毛垂下: ['curl', -.61],
  鳍耳抬起: ['fins', .63], 鳍耳垂下: ['fins', -.58], 单耳微抬: ['tilt', .53], 鬓发轻摆: ['locks', .49],
  吐舌: ['tongueOut', .94], 张嘴: ['mouthOpen', .92],
}
const changes = { 轻: .59, 稍: .78, 微微: .57, 轻轻: .59, 偷偷: .68, 略: .72, 更: 1.15 }
const phases = ['start','turn','settle']
const exampleTimes = [.18,.43,.71]
const unsupported = /鼓腮|鼓起.{0,2}脸|咬唇|露齿|流泪|哭泣|咧嘴|翻白眼|挥手|转身|跳舞/
const request = /^(?:请|你|能不能|帮我|给我|试着|再)*(?:创作|设计|编排|新建|创建|做一版)(?:.{0,12}?)(?:表情|神态|表演)/
const edit = /^(?:请|你|能不能|帮我|再)*(?:(?:修改|调整|改一下|迭代|优化|沿用|复用).{0,12}(?:表情|神态|表演|草稿)|(?:把|让|用)?(?:刚才|刚刚|上一版|上一个|之前|这个|那个).{0,7}(?:表情|神态|表演|草稿).{0,10}(?:再|改|调|换|收|轻|强|慢|快|保持|加|减|去掉))/
// Examples can only be rehearsed by name. Normal routing and composition
// use the reviewed library and never accept these as published entries.
const pool = repertoire(undefined, 'mate')
const samples = new Map(examples.map(s => [s.id, checkSkill(s)]))
const remembered = checkLibrary().find(s => s.id === 'remembered' && s.version === 1)
if (remembered) samples.set('remembered', { ...remembered, status: 'draft' })
const names = new Map([['害羞','bashful'], ['分享喜悦','warmth-reply'], ['被记住','remembered'], ['忍笑','speech-smile']])
const hash = data => createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0,12)

function pose(text, previous) {
  if (text === '保留' && previous) return { ...previous }
  if (text === '自然' || text === '放松') return { eyes:0 }
  const result = {}
  for (const token of text.split(/[，,、+\s；;和]+/u).filter(Boolean)) {
    const prefix = token.match(/微微|轻轻|偷偷|^(轻|稍|略|更)/)?.[0]
    const name = prefix ? token.replace(prefix,'') : token
    if (!Object.hasOwn(palette,name)) throw Error('unsupported')
    const [key,amount] = palette[name]
    if (Object.hasOwn(result,key)) throw Error('conflict')
    result[key] = Math.round(amount * (changes[prefix] ?? 1)*1000)/1000
  }
  if (!Object.keys(result).length || Object.keys(result).length > 6) throw Error('size')
  return result
}

export function composeDraft(plan, prior, direction = '') {
  // The designer supplies synthetic examples, never the chat transcript.
  if (unsupported.test(direction)) return { kind:'missing', reason:'unsupported-capability' }
  if (prior && /原样|复用|沿用|保持不变/.test(direction)) return {kind:'reuse', skill:prior, reason:'requested'}
  const scale = /收一点|收敛|更轻|弱一点|小一点|轻一点|含蓄/.test(direction) ? .72 :
    /强一点|明显一点|夸张一点/.test(direction) ? 1.12 : 1
  const tempo = /慢一点|慢些/.test(direction) ? 1.13 : /快一点|快些/.test(direction) ? .89 : 1
  const adjustOnly = prior && (scale!==1 || tempo!==1) && !/眉|眼|鬓发|笑|鳍耳|呆毛|视线|垂眸|脸红/.test(direction)
  const beats = phases.map((part,i)=>{
    const old = prior?.beats[i]?.[1]
    const next = adjustOnly ? old : pose(plan[part],old)
    return [exampleTimes[i],next]
  })
  if (!beats.some(([,row])=>Object.values(row).some(x=>x!==0))) throw Error('empty')
  const range = (values, factor, lo, hi) => values.map(x=>Math.min(hi,Math.max(lo,Math.round(x*factor*100)/100)))
  const strength = range(prior?.strength ?? [.44,.84],scale,.2,1)
  const duration = range(prior?.duration ?? [1.31,1.85],tempo,1,2.8)
  const signature = s=>hash([s.beats,s.strength,s.duration])
  const known = [prior,...pool].find(s=>s && signature(s)===signature({beats,strength,duration}))
  if (known) return {kind:'reuse', skill:known, reason:'identical-score'}
  const meta = prior ?? {
    id:'take-'+hash(beats), intent:plan.intent,
    user:[plan.when], reply:[plan.reply], avoid:[plan.avoid], example:[plan.when,plan.reply],
  }
  const skill = checkSkill({
    ...meta, status:'draft', speaker:'mate', release:.16, version:prior ? prior.version+1 : 1,
    source:prior ? prior.id+'@'+prior.version : 'Pi · compose_expression',
    strength,duration,beats,
  })
  return { kind:prior ? 'variation':'new', reason:prior ? 'revise-last-score':'new-score', skill }
}

const short = str({minLength:2,maxLength:24})
const directions = str({minLength:2,maxLength:50})
export function expressionStudio(path) {
  let drafts = []
  let invalid = false
  if (path) {
    try {
      drafts = JSON.parse(readFileSync(path,'utf8')).slice(-36)
        .map(s => checkSkill({ release:.16, ...s })).filter(s=>s.status==='draft' && s.speaker==='mate')
    } catch (err) {
      if (err.code!=='ENOENT') {
        invalid = true
        console.warn('表情草稿文件校验失败，保留文件并暂停写入。')
      }
    }
  }
  function remember(skill) {
    if (invalid) return false
    // A recurring direction cannot evict an intentional take or fork its revision.
    const next = [...drafts,skill]
    if (next.filter(s=>!s.id.startsWith('mix-')).length>24)
      next.splice(next.findIndex(s=>!s.id.startsWith('mix-')),1)
    if (path) {
      try {
        writeFileSync(path+'.tmp',JSON.stringify(next,null,2)+'\n',{mode:0o600})
        renameSync(path+'.tmp',path)
      } catch {
        try { rmSync(path+'.tmp', {force:true}) } catch {}
        return false
      }
    }
    drafts = next
    return true
  }
  return {
    get hasDrafts() { return drafts.length > 0 || invalid },
    rehearse(input,name) {
      if (input.reference || input.invite || input.held) return
      const text = withoutAddress(input.text,name,input.voice).replace(/[\s，,。！？!?]/g,'')
      const sample = text.match(/^(?:请|帮我|给我|再)*(?:试演|预演)(?:一下)?(害羞|分享喜悦|被记住|忍笑)(?:的)?(?:表情|草稿)?(?:吧|好吗)?$/)
      if (sample) {
        const skill = samples.get(names.get(sample[1]))
        if (skill?.status === 'draft' && skill.id === 'speech-smile')
          return { text:skill.example[1], mood:'smile', rehearsal:skill }
        if (skill?.status === 'draft') return { text:'你看，这样呢？', mood:'soft', rehearsal:skill }
      }
      const match = text.match(/^(?:请|帮我|给我|再)*(?:试演|预演)(?:一下)?(刚才|刚刚|最新|上一版|上一个|这个|那个)?的?(?:表情|神态|表演|草稿)(?:草稿)?(?:吧|好吗)?$/)
      if (!match) return
      const last = drafts.findLast(s=>!s.id.startsWith('mix-')) ?? drafts.at(-1)
      const skill = match[1]==='上一版'
        ? drafts.findLast(s=>s.id===last?.id && s.version===last.version-1) : last
      return skill ? {text:'你看，这样呢？',mood:'soft',rehearsal:skill}
        : {text:'还没有这一版的草稿。',mood:'soft'}
    },
    // A compound intention with two clear readings is useful for rehearsal.
    // Work from repertoire data only. No player quote or generated reply is saved.
    observe(input,reply,mood) {
      if (invalid || input.held || input.reference || input.invite || !reply) return
      const context={speaker:'mate',history:[{speaker:'user',text:input.text}],text:reply,mood,place:input.place}
      const found=pool.filter(s=>routePerformance(context,[s]).confidence===1)
      if (found.length!==2 || drafts.filter(s=>s.id.startsWith('mix-')).length>=12) return
      const [a,b]=found.sort((p,q)=>input.text.indexOf(p.user.find(w=>input.text.includes(w))) -
        input.text.indexOf(q.user.find(w=>input.text.includes(w))))
      const source=a.id+'@'+a.version+' + '+b.id+'@'+b.version
      const id='mix-'+hash(source)
      if (drafts.some(s=>s.id===id) || pool.some(s=>s.id===id)) return
      const beats=exampleTimes.map((t,i)=>{
        const left=samplePerformance(a,t,a.strength[1]),right=samplePerformance(b,t,b.strength[1])
        const w=[.12,.54,.94][i], pose={}
        for(const k of new Set([...Object.keys(left),...Object.keys(right)]))
          pose[k]=Math.round(1000*((left[k]??0)*(1-w)+(right[k]??0)*w))/1000
        return [t,pose]
      })
      const skill=checkSkill({id,version:1,status:'draft',speaker:'mate',source,
        release:.16,intent:(a.intent+' → '+b.intent).slice(0,80),beats,strength:[.52,.88],duration:[1.42,1.93],
        user:[a.user[0],b.user[0]],reply:[a.reply[0],b.reply[0]],avoid:[a.avoid[0],b.avoid[0]],
        example:[(a.example[0]+b.example[0]).slice(0,80),(a.example[1]+b.example[1]).slice(0,80)]})
      if (remember(skill)) return {kind:'new',reason:'compound-intent',skill}
    },
    clear() {
      drafts = []
      invalid = false
      if (path) rmSync(path,{force:true})
    },
    prepare(input,name) {
      if (input.reference || input.held || input.invite) return
      const text = withoutAddress(input.text,name,input.voice)
      if (/[“「『"”」』]|不要|停止|取消|别再/.test(text)) return
      const revise = edit.test(text)
      if (!revise && !request.test(text)) return
      const prior = revise ? drafts.findLast(s=>!s.id.startsWith('mix-')) ?? drafts.at(-1) : undefined
      const unavailable = revise && !prior
      const controls = Object.keys(palette).join('、')
      let candidate
      const tool = {
        name:'compose_expression', label:'编排表情草稿', required:true,
        description:'把创作意图写成一段表情草稿，三拍只用给定词表。不会立即表演或发布。',
        parameters: obj({
          ...(revise ? {} : { intent:short, when:short, reply:short, avoid:short }),
          start:directions, turn:directions, settle:directions,
        }),
        async execute(_id,plan,signal) {
          signal?.throwIfAborted()
          try {
            candidate = composeDraft(plan,prior,text)
            if (candidate.kind==='new') {
              const known = drafts.find(s=>s.id===candidate.skill.id && s.version===1)
              if (known) candidate={kind:'reuse',reason:'existing-draft',skill:known}
            }
          } catch {
            candidate = {kind:'rejected', reason:'invalid-plan'}
          }
          return {content:[{type:'text',text:candidate.kind}]}
        },
      }
      const prompt = '只调用 compose_expression 编排表情，不说话。'+
        (revise ? '上一版三拍为'+ JSON.stringify(prior?.beats)+'。不改变的拍只写“保留”。纯强度或速度微调三拍全写“保留”。' :
        'intent 是情绪转折。when 和 reply 各写一句很短的虚构触发语和回应，avoid 写反例，不引用个人信息。')+
        'start 起、turn 转、settle 收，分别只能填写以下动作，用顿号分隔，可以加“轻”字：'+controls+
        '、自然。例：抬眉、呆毛竖起。鳍耳和呆毛只在适合时加入。'
      return {
        tool, prompt,
        immediate:unavailable ? '还没有可以修改的表情草稿。' : unsupported.test(text) ? '这个动作我还做不到，先不写进草稿。' : undefined,
        finish(trace,signal) {
          signal.throwIfAborted()
          const result = candidate ?? {kind:'rejected',reason:'no-plan'}
          trace.expression = result
          if (result.kind==='reuse') return '这次可以沿用原来的那一版。'
          if (result.kind==='new' || result.kind==='variation') {
            if (!remember(result.skill)) {
              trace.expression = {kind:'rejected',reason:'draft-storage'}
              return '这次没能保存表情草稿。'
            }
            return result.kind==='new' ? '表情草稿写好了，先留着看效果。' : '我把改过的版本另存成草稿了。'
          }
          return '这次的表情没编排好，原来的版本还在。'
        },
      }
    },
  }
}
