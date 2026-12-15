import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { defaultMateConfig, spPresets } from '../server/mate-config.mjs'
import { canStart, createDesire, ordinaryConfig } from '../server/desire.mjs'
import { initialDesire, expressionFor, acceptedOffer } from '../src/game/desire.mjs'
import { motionAccess } from '../src/game/motion.mjs'
import { prepareTurn } from '../server/mate-context.mjs'
import { parseDecision, decisionMessages } from '../server/intimacy.mjs'
import { DeepSeekPerformance } from '../src/game/deepseek-performance.ts'

const adult = { ...defaultMateConfig, profile:'adult-romance', systemPrompt:spPresets.find(p=>p.id==='adult-romance').systemPrompt }
const high = { libido:86, arousal:86, inhibition:10, initiative:85 }
const body = { version:1, adult:true, free:true, status:'idle', distance:1.4 }
const scene = { body, visible:true, ready:true, place:'room' }
const snapshot = { mate:{name:'deepseek'}, recent:[], saved:[], story:'beach' }

function fixture(values = high) {
  let at = 1000
  const store = createDesire(() => at)
  const token = store.open(false)
  const get = () => store.get(token)
  const update = values => store.inspect({ id:get().id, revision:get().revision, values })
  if (values) update(values)
  function tick(elapsed=0, overrides={}) {
    at += elapsed
    return store.tick(get(), { ...scene, ...overrides })
  }
  const turn = (text, replyTo, extra) => store.turn(get(), { ...scene, text, replyTo, ...extra }, 'deepseek')
  function offer(language='zh', spoken=true, choice=language==='ja'?'hug':'cheek') {
    tick()
    const {plan} = tick(12000,{language})
    assert.equal(plan.phase,'idle')
    const result = store.resolve(get(),plan,{choice,eyes:'heart',gesture:'care',
      text:choice==='cheek'?'我想亲亲你的脸颊，可以吗？':choice==='desire'?'我想谈谈性需求，可以吗？':'ハグしてもいい？'})
    assert.ok(result.id)
    if (spoken) store.presented(get(), { invitation:result.id, mood:'smile', ...result.line.affect })
    return result
  }
  return { store, token, get, turn, tick, update, offer, pass: ms => { at += ms } }
}

test('only an adult creator profile with motion is eligible, ordinary prompts exclude the adult SP', () => {
  assert.equal(canStart(defaultMateConfig), false)
  assert.equal(canStart(adult), true)
  assert.equal(canStart({...adult,systemPrompt:'未成年'}), false)
  assert.equal(canStart({...adult,skills:{compose_motion:{enabled:false}}}), false)
  const config = ordinaryConfig({...adult,systemPrompt:'成年女性，独立私密设定'})
  const input = { text:'今天有什么打算', body, affect:expressionFor(high) }
  const normal = prepareTurn(input,snapshot,config).prompt[0].content
  assert.doesNotMatch(normal,/独立私密设定|当前相处方式|鲸鱼娘少女/)
  assert.match(prepareTurn(input,snapshot,adult).prompt[0].content,/直白表达自己的心动/)
  assert.equal(ordinaryConfig(defaultMateConfig),defaultMateConfig)
})

test('separate desire, inhibition and initiative drive live expression skills, never permissions', () => {
  const shy = expressionFor({...initialDesire,arousal:58})
  const bold = expressionFor(high)
  assert.equal(shy.tone,'含蓄')
  assert.equal(shy.eligible,true)
  assert.equal(bold.tone,'直白')
  assert.equal(bold.eligible,true)
  assert.equal(expressionFor({...high,inhibition:95}).face,null)
  assert.equal(expressionFor({...high,initiative:0}).eligible,false)
  const player = new DeepSeekPerformance()
  for (const e of [shy,bold]) {
    assert.equal(player.express(e.face,e.strength),true)
    for (let i=0;i<7;i++) player.step(.1,false)
    assert.ok(player.step(.05,false).blush>0)
    assert.deepEqual(player.step(.01,true),{})
  }
  assert.equal(motionAccess('好呀',true).eligible,false)
  for (const maybe of ['好呀？','好吧……','嗯','好，等等','如果我说好呀','昨天答应了','其实不愿意','不要']) {
    assert.equal(acceptedOffer(maybe,'cheek'),undefined)
  }
})

test('the editor cannot create sessions, issue contact, expose tokens or overwrite a stale session', () => {
  const x = fixture(null)
  const id = x.get().id
  const other = x.store.open(true)
  const bad = { id,revision:0,values:high }
  for (const changes of [{id:'other'}, {allow:true}, {values:{...high,arousal:101}},
    {values:{...high,arousal:3.2}}, {values:{...high,initiative:'1'}}, {values:{...high,extra:0}}]) {
    assert.ok(x.store.inspect({...bad,...changes}).error)
  }
  x.turn('今天想去海边聊点私密的事')
  x.get().recent.push({user:'私密的事'})
  x.store.presented(x.get(), {mood:'smile',tone:'直白',face:null,gesture:null,invitation:'私密的事'})
  const result = x.store.inspect(bad)
  assert.deepEqual(result.sessions[0].values,high)
  assert.deepEqual(result.sessions[1].values,initialDesire)
  assert.ok(!JSON.stringify(result).includes(x.token) && !JSON.stringify(result).includes(other))
  assert.doesNotMatch(JSON.stringify(result),/私密的事/)
  assert.ok(x.store.inspect(bad).error)
  x.store.close(x.token)
  assert.equal(x.store.inspect().sessions.length,1)
  x.pass(60000)
  assert.deepEqual(x.store.inspect(),{sessions:[]})
  assert.ok(x.store.inspect(bad).error)
})

test('optional dialogue display follows client permission and can be withdrawn without leaving a transcript', () => {
  const x=fixture()
  const latest=()=>x.store.inspect().sessions[0].last
  const report={tone:'直白',mood:'smile',face:'warmth',gesture:'bright',seq:7,sample:'试验台词。'}
  x.store.presented(x.get(),report)
  assert.equal(latest().sample,undefined)
  x.store.mirror(x.get(),true)
  x.store.presented(x.get(),report)
  assert.equal(latest().sample,report.sample)
  x.store.presented(x.get(),{seq:6,sample:'试验台词。旧句。',continuation:true})
  assert.equal(latest().sample,report.sample)
  x.store.presented(x.get(),{seq:7,sample:'试验台词。下一句。',continuation:true})
  assert.equal(latest().sample,'试验台词。下一句。')
  x.store.mirror(x.get(),false)
  x.store.presented(x.get(),{seq:7,sample:'试验台词。下一句。',continuation:true})
  assert.doesNotMatch(JSON.stringify(x.store.inspect()),/试验台词/)
})

test('asking about her invitation retains its meaning but consumes permission for the next yes', () => {
  const x=fixture()
  const invitation=x.offer()
  const answer=x.turn('为什么呀',invitation.id)
  assert.equal(answer.plan.prior.text,invitation.line.text)
  assert.equal(x.turn('好呀',invitation.id).step,undefined)
})

test('only shared events and active time change arousal, the same hand is counted once', () => {
  const x = fixture(null)
  x.tick()
  x.tick(0,{hand:true})
  x.tick(0,{hand:true})
  assert.equal(x.get().values.arousal,42)
  x.tick(0,{body:{...body,mutual:true},songEnded:true})
  assert.equal(x.get().values.arousal,67)
  x.tick(0,{visible:false})
  x.tick(40000,{visible:false,songEnded:true})
  assert.equal(x.get().values.arousal,67)
  x.tick()
  for (let i=0;i<18;i++) x.tick(5000,{ready:false})
  assert.ok(Math.abs(x.get().values.arousal-57.5)<.001)
  x.turn('我真的好喜欢你')
  assert.ok(Math.abs(x.get().values.arousal-69.5)<.001)
  const before=x.get().values.arousal
  x.turn('如果我说喜欢你呢')
  assert.equal(x.get().values.arousal,before)
})

test('one invitation after a quiet period, no repetition for silence or during comfort', () => {
  for (const bad of [{visible:false},{ready:false},{touchEnabled:false},{body:{...body,free:false}},{body:{...body,distance:6}}, {body:{...body,adult:false}}]) {
    const x=fixture()
    x.tick()
    assert.deepEqual(x.tick(13000,bad),{})
    assert.deepEqual(x.tick(20000),{})
    assert.deepEqual(x.tick(11999),{})
    assert.equal(x.tick(1).plan.phase,'idle')
    for(let i=0;i<12;i++) assert.deepEqual(x.tick(10000),{})
  }
  const x=fixture()
  assert.deepEqual(x.turn('今天好累，只想有人听我说话'),{})
  for(let i=0;i<10;i++) assert.deepEqual(x.tick(10000),{})
  assert.match(x.store.inspect().sessions[0].reason,/先听/)
})

test('speech preparation does not consume response time and repeated playback reports cannot extend it', () => {
  for (const delay of [24999,25000]) {
    const x=fixture()
    const offer=x.offer('zh',false)
    x.pass(18000)
    const report={invitation:offer.id,mood:'smile',...offer.line.affect}
    x.store.presented(x.get(),report)
    x.pass(3000)
    x.store.presented(x.get(),report)
    x.pass(delay-3000)
    assert.equal(!!x.turn('好呀',offer.id).plan?.step,delay===24999)
  }
})

test('a spoken offer binds one explicit answer to its target, scene and deadline, in Chinese and Japanese', () => {
  const x=fixture()
  const {id}=x.offer()
  const assent=x.turn('好呀！',id).plan
  assert.equal(assent.phase,'accept')
  const action=x.store.resolve(x.get(),assent,{choice:'accept',eyes:'natural',gesture:null,text:'我也愿意。'})
  assert.equal(action.accepted,id)
  assert.deepEqual(action.step,{part:'head',to:'cheek'})
  assert.equal(x.turn('好呀',id).step,undefined)
  for(let i=0;i<8;i++) assert.deepEqual(x.tick(10000),{})
  assert.equal(x.tick(10000).plan.phase,'idle')
  const y=fixture({...initialDesire,arousal:58})
  const other=y.offer('ja')
  assert.equal(other.line.language,'ja')
  assert.deepEqual(y.turn('いいよ',other.id).plan?.step,{part:'both',to:'shoulder'})
  for(const override of [{place:'studio'},{body:{...body,free:false}},{body:{...body,distance:5}},{held:true},{reference:'postcard'}]){
    const z=fixture()
    assert.equal(z.turn('可以',z.offer().id,override).plan?.step,undefined)
  }
  for (const condition of ['unspoken','unrelated','expired','wrong-id','hidden']) {
    const z=fixture()
    const invitation=z.offer('zh',condition!=='unspoken')
    if (condition==='unrelated') z.turn('晚饭吃什么')
    if (condition==='expired') z.pass(25000)
    if (condition==='hidden') z.tick(1000,{visible:false})
    assert.equal(z.turn('可以',condition==='wrong-id' ? id : invitation.id).plan?.step,undefined)
  }
})

test('decline or interruption suspends proactive behaviour even after the editor sets all controls again', () => {
  for (const text of ['先不要','今天不想亲','别碰我','好呀，等等','我还没准备好','停','下次吧','其实我更想自己待一阵。','能让我一个人静静吗','やめて',null]) {
    const x=fixture()
    const {id}=x.offer()
    if (text) assert.equal(x.turn(text,id).plan.phase,'decline',text)
    else x.store.pause(x.get())
    x.update(high)
    assert.equal(x.turn('好呀',id).step,undefined)
    assert.equal(x.turn('喜欢你').effect,undefined)
    for(let i=0;i<15;i++) assert.deepEqual(x.tick(10000,{hand:true}),{})
    assert.match(x.store.inspect().sessions[0].reason,/停止/)
  }
})

test('game HTTP requires a confirmed, device-scoped live session and discards private turns when revoked', async t=>{
  const tmp=mkdtempSync(join(tmpdir(),'mate-adult-'))
  const dir=process.cwd()
  process.chdir(tmp)
  t.after(()=>{process.chdir(dir);rmSync(tmp,{recursive:true,force:true})})
  const {api}=await import('../server/api.mjs')
  const settingsPath=join(tmp,'config.json'), statePath=join(tmp,'state.json')
  const enabled=()=>writeFileSync(settingsPath,JSON.stringify(adult))
  enabled()
  const route=api({settingsPath,statePath,config:{name:'fixture'},decide:async(_p,plan)=>{
    assert.equal(plan.phase,'decline')
    return {choice:'ease',eyes:'natural',gesture:null,text:'好，咱们换个话题。'}
  }})
  const server=createServer((req,res)=>route(req,res,req.url,req.headers['x-test-paired']==='1'))
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const call=(data,path='adult',paired=false)=>fetch('http://127.0.0.1:'+server.address().port+'/api/'+path,
    {method:'POST',body:JSON.stringify(data),headers:{'X-Test-Paired':paired?'1':'0'}})
  const open=()=>call({op:'open',confirm:true})
  assert.equal((await call({op:'open'})).status,403)
  assert.equal((await call({op:'open',confirm:'true'})).status,403)
  const input={text:'今天先不要亲我了',place:'room',body}
  assert.equal((await call(input,'talk')).status,403)
  const {token}=await (await open()).json()
  assert.equal((await call({token,op:'tick',...scene},'adult',true)).status,403)
  assert.equal((await call({...input,adultSession:token,body:{...body,adult:false}},'talk')).status,403)
  const response=await call({...input,adultSession:token},'talk')
  const events=(await response.text()).trim().split('\n').map(row=>JSON.parse(row))
  assert.equal(events.at(-1).private,true)
  assert.equal(events.at(-1).source,'intimacy')
  assert.equal(events.some(e=>e.motion),false)
  assert.ok(!existsSync(statePath)||!readFileSync(statePath,'utf8').includes(input.text))
  assert.ok(!JSON.stringify(route.inspectDesire()).includes(input.text))
  writeFileSync(settingsPath,JSON.stringify(defaultMateConfig))
  assert.equal((await open()).status,403)
  assert.deepEqual(route.inspectDesire(),{sessions:[]})
  enabled()
  assert.equal((await call({op:'tick',token,...scene})).status,403)
  const second=await (await open()).json()
  assert.equal((await call({op:'close',token:second.token})).status,200)
  assert.deepEqual(route.inspectDesire(),{sessions:[]})
})
function generate(plan, choice, text, fields={}) {
  return parseDecision(JSON.stringify({choice,text,eyes:'heart',gesture:'care',...fields}),plan)
}

test('the model sees the current situation and recent private context but no player credential',()=>{
  const x=fixture()
  x.get().recent.push({user:'上一轮的问题',text:'上一轮的回答'})
  x.tick(0,{hand:true})
  const {plan}=x.tick(12000,{place:'studio',night:true,hand:true,token:x.token})
  const messages=decisionMessages(plan,adult,'deepseek')
  const details=JSON.parse(messages.at(-1).content)
  assert.equal(details.所在位置,'卧室')
  assert.equal(details.时间,'夜晚')
  assert.equal(details.牵手,true)
  assert.equal(details.刚才,'牵手')
  assert.equal(details.状态.基础性欲,high.libido)
  assert.deepEqual(details.对话,[['上一轮的问题','上一轮的回答']])
  assert.equal(JSON.stringify(messages).includes(x.token),false)
  const off={...adult,memory:{...adult.memory,recentTurns:0}}
  assert.deepEqual(JSON.parse(decisionMessages(plan,off,'deepseek')[1].content).对话,[])
  const silence=x.store.resolve(x.get(),plan,generate(plan,'wait',''))
  assert.deepEqual(silence, {quiet:true,glance:{eyes:'heart',blush:plan.effect.blush*.55}})
  x.store.presented(x.get(),{silent:'glance',...silence.glance})
  assert.match(x.store.inspect().sessions[0].log[0].text,/无台词 · 爱心眼/)
  assert.equal(x.get().offer,null)
  assert.equal(x.get().decision,'保持安静')
})

test('a desire is not a motion request, both participants have a new choice after each answer',()=>{
  for(const reply of ['好呀','我也想','我也想，你想怎么开始？','巧了，我心里正想着和你一样的事。']){
    const x=fixture()
    const first=x.offer('zh',true,'desire')
    const {plan}=x.turn(reply,first.id)
    assert.equal(plan.phase,'reply')
    assert.equal(plan.step,undefined)
    assert.equal(generate(plan,'accept','好。'),undefined)
    const ask=x.store.resolve(x.get(),plan,generate(plan,'kiss','想跟你接吻，你愿意吗？',{eyes:'star',reaction:'mutual'}))
    assert.equal(ask.kind,'kiss')
    assert.equal(ask.step,undefined)
    assert.equal(ask.line.affect.eyes,'star')
    assert.ok(!JSON.stringify(x.store.inspect()).includes(ask.line.text))
    x.store.presented(x.get(),{invitation:ask.id,mood:ask.line.mood,...ask.line.affect})
    const next=x.turn('好呀',ask.id).plan
    assert.equal(next.phase,'accept')
    assert.equal(generate(next,'accept','还是算了。'),undefined)
    assert.equal(generate(next,'accept','那我来抱抱你。'),undefined)
    const agreed=reply==='我也想'
    const result=x.store.resolve(x.get(),next,agreed?generate(next,'accept','嗯，我也愿意。'):generate(next,'ease','我想再等一等。'))
    assert.deepEqual(result.step,agreed?{part:'head',to:'lips'}:undefined)
    assert.equal(result.accepted,agreed?ask.id:undefined)
    assert.equal(x.turn('好呀',ask.id).plan,undefined)
  }
})

test('malformed, contradictory or out of scope model answers never become an action',()=>{
  const x=fixture()
  x.tick()
  const {plan}=x.tick(12000)
  assert.equal(parseDecision('not json',plan),undefined)
  for(const [choice,text,fields] of [
    ['desire','你现在是什么感受？'],['desire','我想要你帮我去拿点冰块。'],['desire','我想要你，别躲开我。'],
    ['talk','能抱抱你吗？'],['talk','聊聊天。',{eyes:'hidden'}],['talk','聊聊天。',{motion:'lips'}],
    ['hug','亲一下你的脸颊好吗？'],['cheek','能同时抱抱你和亲亲你的脸颊吗？'],
    ['cheek','我已经亲了你的脸。'],['cheek','可以接吻吗？'],['kiss','愿意接吻吗？'],['accept','好呀。'],
  ]) assert.equal(generate(plan,choice,text,fields),undefined,text)
  assert.equal(generate(plan,'desire','我现在有点性欲，你呢？').choice,'desire')
  const invalid=x.store.resolve(x.get(),plan,undefined)
  assert.deepEqual(invalid,{unavailable:true})
  assert.equal(x.get().offer,null)
  const y=fixture()
  const {plan:listen}=y.turn('你为什么这样想？',y.offer('zh',true,'desire').id)
  assert.equal(listen.phase,'reply')
  assert.equal(generate(listen,'kiss','愿意接吻吗？',{reaction:'curious'}),undefined)
  assert.equal(generate(listen,'talk','我想听听你怎么想。',{reaction:'curious'}).choice,'talk')
  const {plan:decline}=y.turn('我还没准备好')
  assert.equal(generate(decline,'desire','我有性欲。'),undefined)
  assert.equal(generate(decline,'ease','再试一下吗？'),undefined)
  assert.deepEqual(generate(decline,'ease','好的，听你的。'),{choice:'ease',text:'好的，听你的。',eyes:'natural',gesture:null})
})

test('a neutral aside does not force a blush or prevent the player from asking about desire',()=>{
  const x=fixture()
  x.tick()
  const {plan}=x.tick(12000)
  const talk=x.store.resolve(x.get(),plan,generate(plan,'talk','今天很安静。',{eyes:'natural',gesture:'still'}))
  assert.equal(talk.line.affect,undefined)
  x.store.presented(x.get(),{invitation:talk.id,mood:'soft',tone:'日常',face:null,gesture:null})
  assert.equal(x.turn('你有性需求时想怎么说？',talk.id).plan.phase,'discuss')
})

test('an inferred change of subject or decline has no contact authority and only exposes her interpretation',()=>{
  for (const reaction of ['change','decline']) {
    const x=fixture()
    const text=reaction==='change'?'咱们晚饭准备做什么？':'这件事我想留到周末。'
    const {plan}=x.turn(text,x.offer('zh',true,'desire').id)
    assert.equal(plan.phase,'reply')
    const d=generate(plan,'talk','今晚吃点鱼吧。',{reaction})
    const result=x.store.resolve(x.get(),plan,d)
    assert.equal(result.step,undefined)
    assert.equal(result.id,undefined)
    assert.equal(x.get().paused,reaction==='decline')
    assert.equal(result.line?.affect,undefined)
    assert.match(JSON.stringify(x.store.inspect()),/她的理解/)
    assert.ok(!JSON.stringify(x.store.inspect()).includes(text))
  }
})

test('delayed model results cannot outlive a reply, an interrupt, a settings change or the session',()=>{
  for(const action of ['reply','pause','update','close']){
    const x=fixture()
    const s=x.get()
    x.tick()
    const {plan}=x.tick(12000)
    const draft=generate(plan,'hug','可以抱抱你吗？')
    if(action==='reply') x.turn('今天吃什么')
    if(action==='pause') x.store.pause(s)
    if(action==='update') x.update({...high,initiative:0})
    if(action==='close') x.store.close(x.token)
    assert.equal(plan.controller.signal.aborted,true,action)
    assert.deepEqual(x.store.resolve(s,plan,draft),{})
    assert.equal(s.offer,null)
  }
  const z=fixture()
  const {plan}=z.turn('好呀',z.offer().id)
  z.pass(25001)
  assert.deepEqual(z.store.resolve(z.get(),plan,generate(plan,'accept','好的。')),{quiet:true})
})

test('a one-off face preview never changes preferences, calls the model or authorizes touch',()=>{
  const x=fixture()
  const s=x.get()
  const play=preview=>x.store.inspect({id:s.id,revision:s.revision,preview})
  assert.ok(play('unknown').error)
  for(const eyes of ['natural','star','heart']){
    play(eyes)
    assert.deepEqual(x.tick(),{preview:{eyes,blush:.92}})
    assert.deepEqual(x.tick(),{})
    assert.equal(s.offer,null)
    assert.deepEqual(s.values,high)
  }
  play('heart')
  x.tick(12500,{ready:false})
  assert.deepEqual(x.tick(),{})
  x.store.pause(s)
  assert.ok(play('heart').error)
})

test('iris shapes and cheek tint rise, fade and clear on interruption or reduced motion',()=>{
  const perf=new DeepSeekPerformance()
  const tint={set:(...values)=>values}
  for(const [eye,values] of [['heart',[1,0,.9]],['star',[0,1,.9]],['natural',[0,0,.9]]]){
    perf.colorFace(eye,.9)
    assert.deepEqual(perf.tint(tint,true),[0,0,0])
    perf.step(.2,false)
    perf.step(.1,false)
    assert.deepEqual(perf.tint(tint,true),values)
    for(let i=0;i<40;i++) perf.step(.1,false)
    const faded=perf.tint(tint,true)[2]
    assert.ok(faded>0&&faded<.9)
    for(let i=0;i<7;i++) perf.step(.1,false)
    assert.deepEqual(perf.tint(tint,true),[0,0,0])
  }
  for (const clear of [()=>perf.release(),()=>perf.step(.1,true),()=>perf.tint(tint,false)]){
    perf.colorFace('star',1)
    perf.step(.2,false)
    clear()
    assert.deepEqual(perf.tint(tint,true),[0,0,0])
  }
})
