import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DeepSeekPerformance } from '../src/game/deepseek-performance.ts'
import { checkSkill } from '../src/game/performance.mjs'
import { repertoire } from '../src/game/expression-library.mjs'
import { expressionStudio, composeDraft } from '../server/expression-studio.mjs'

const plan={intent:'明明开心却装作不在意',when:'收到礼物',reply:'好吧我收下啦',avoid:'拒绝礼物',
  start:'呆毛竖起、抬眉',turn:'垂眸、鳍耳垂下',settle:'偷偷微笑、鬓发轻摆'}
const input={text:'创作一个表情，明明开心却装作不在意'}
const revise={text:'把刚才的表情再收一点，慢一点。'}

test('the score is validated data and supports independently authored, withheld and retired versions',()=>{
  const {skill}=composeDraft(plan)
  for(const [key,value] of Object.entries({beats:[[.2,{Hips:.8}]],user:[],speaker:'user',duration:[0,3],id:'A!',code:'no'}))
    assert.throws(()=>checkSkill({...skill,[key]:value}),new RegExp(key))
  assert.throws(()=>checkSkill({...skill,beats:[[.29,{curl:1.1}]]}),/beats.0.curl/)
  assert.throws(()=>checkSkill({...skill,beats:[[.4,{fins:.4}],[.41,{fins:-.8}]]}),/beats.1/)
  assert.deepEqual(repertoire({skills:[skill],history:[]}), [])
  assert.equal(skill.status,'draft')
  assert.equal(composeDraft(plan,skill).kind,'reuse')
  assert.equal(composeDraft(plan,undefined,'鼓起脸颊').kind,'missing')
  assert.throws(()=>composeDraft({...plan,turn:'挥手'}))
  assert.throws(()=>composeDraft({...plan,turn:'眯眼、睁大眼睛'}))
})

test('only explicit creative turns expose the Pi tool, edits preserve the original, abort discards',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'deepseek-studio-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'drafts.json')
  const studio=expressionStudio(file)
  for(const bad of [{text:'你有什么表情？'},{text:'她说“设计一个表情”'},{text:'别创作一个表情'},{...input,held:true}])
    assert.equal(studio.prepare(bad,'Mate'),undefined)
  const signal=new AbortController()
  const session=studio.prepare(input,'Mate')
  const trace={}
  await session.tool.execute('sample',plan,signal.signal)
  session.finish(trace,signal.signal)
  assert.equal(trace.expression.kind,'new')
  const edit=expressionStudio(file).prepare(revise,'Mate')
  await edit.tool.execute('sample',{start:'眯眼',turn:'保留',settle:'保留'},signal.signal)
  edit.finish(trace,signal.signal)
  const [a,b]=JSON.parse(readFileSync(file))
  assert.equal(b.version,a.version+1)
  assert.equal(b.status,'draft')
  assert.deepEqual(a.beats,b.beats)
  assert(b.strength[1]<a.strength[1] && b.duration[1]>a.duration[1])
  signal.abort()
  assert.throws(()=>edit.finish(trace,signal.signal))
  assert.equal(JSON.parse(readFileSync(file)).length,2)
})

test('rehearsal is one-shot, explicit and can compare the previous unpublished version',async()=>{
  const studio=expressionStudio()
  const token=new AbortController().signal
  for(const input of [{text:'设计一个表情，刚听见好消息'},revise]){
    const session=studio.prepare(input,'Mate')
    await session.tool.execute('plan',plan,token)
    session.finish({},token)
  }
  for(const text of ['她说试演刚才的表情','不要试演刚才的表情','你平时喜欢试演表情吗？'])
    assert.equal(studio.rehearse({text},'Mate'),undefined)
  const last=studio.rehearse({text:'Mate，试演刚才的表情。'},'Mate').rehearsal
  const prior=studio.rehearse({text:'试演上一版表情'},'Mate').rehearsal
  assert.equal(last.version,2)
  assert.equal(prior.version,1)
  const layer=new DeepSeekPerformance()
  layer.rehearse(last)
  assert(layer.step(.24,false).curl>0)
  for(let i=0;i<30;i++)layer.step(.1,false)
  assert.deepEqual(layer.step(.1,false),{})
  layer.rehearse({...last,beats:[[.4,{Hips:1}]]})
  assert.deepEqual(layer.step(.1,false),{})
  assert(!repertoire().some(s=>s.id===last.id))
})

test('named rehearsals stay outside the approved library and respect interruption', () => {
  const studio = expressionStudio()
  const actor = new DeepSeekPerformance()
  for (const [name,id] of [['害羞','bashful'],['被记住','remembered'],['分享喜悦','warmth-reply']]) {
    const { rehearsal } = studio.rehearse({text:'试演'+name+'表情'}, 'Mate')
    assert.equal(rehearsal.id, id)
    assert.equal(rehearsal.status, 'draft')
    const old = actor.token
    assert.ok(actor.rehearse(rehearsal, old))
    assert.ok(actor.busy)
    actor.release()
    assert.equal(actor.rehearse(rehearsal, old), false)
    assert.equal(actor.rehearse({...rehearsal, status:'live'}), false)
    actor.reset()
  }
  assert.equal(studio.rehearse({text:'试演害羞表情',held:true},'Mate'), undefined)
  assert.equal(studio.rehearse({text:'别试演害羞表情'},'Mate'), undefined)
  assert.equal(studio.rehearse({text:'试演刚才的表情'},'Mate').rehearsal, undefined)
})

test('clearing removes authored drafts, but a malformed file cannot be overwritten by a new take', async t => {
  const dir = mkdtempSync(join(tmpdir(),'deepseek-draft-clear-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file = join(dir,'drafts.json')
  const signal = new AbortController().signal
  const studio = expressionStudio(file)
  const job = studio.prepare(input,'Mate')
  await job.tool.execute('take',plan,signal)
  job.finish({},signal)
  assert.ok(studio.hasDrafts)
  studio.clear()
  assert.equal(studio.hasDrafts, false)
  assert.throws(()=>readFileSync(file), {code:'ENOENT'})
  writeFileSync(file,'{')
  const other = expressionStudio(file).prepare(input,'Mate')
  await other.tool.execute('take',plan,signal)
  const trace = {}
  other.finish(trace,signal)
  assert.equal(trace.expression.reason,'draft-storage')
  assert.equal(readFileSync(file,'utf8'),'{')
})
