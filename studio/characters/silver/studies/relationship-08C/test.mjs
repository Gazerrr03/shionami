import test from 'node:test'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {createSession, modes, common, promptFor} from './relationship.mjs'
import {scenes, turnsFor} from './scenes.mjs'

test('All policies keep the same identity and fit the Mate prompt budget',()=>{
  for(const id of Object.keys(modes)){
    const p=promptFor(id)
    assert.ok(p.startsWith(common))
    assert.ok(p.length<=1200)
    assert.equal(p.match(/{{mate.name}}/g).length,1)
  }
  assert.doesNotMatch(promptFor('guardian'),/已经相爱|已确认彼此的心意/)
  assert.throws(()=>createSession('toString'),RangeError)
})
test('Selection is explicit, rejection and affection do not switch, history is scoped',()=>{
  const session=createSession('guardian')
  for(let i=0;i<12;i++)session.begin('我喜欢你').finish('谢谢你告诉我。','soft')
  assert.equal(session.mode,'guardian')
  const old=session.begin('等一下')
  assert.equal(old.recent.length,6)
  session.select('partner')
  assert.ok(old.signal.aborted)
  const next=session.begin('今晚想自己待着')
  assert.deepEqual(next.recent,[])
  next.finish('好。','soft')
  assert.equal(session.mode,'partner')
  session.select('guardian')
  assert.equal(old.finish('迟来的回答','smile'),false)
  assert.equal(session.begin('换个话题').recent.at(-1).user,'我喜欢你')
  session.reset()
  assert.deepEqual(session.begin('重来').recent,[])
  session.select('partner')
  assert.equal(session.begin('继续').recent.length,1)
})
test('Same-mode overlap, duplicate completion and invalid choices are safe',()=>{
  const s=createSession()
  const slow=s.begin('先说')
  const fast=s.begin('等等')
  assert.ok(slow.signal.aborted)
  assert.throws(()=>s.select('other'))
  assert.equal(fast.finish('好。','care'),true)
  assert.equal(fast.finish('重复','soft'),false)
  assert.equal(slow.finish('过时','soft'),false)
  assert.equal(s.begin('听我说').recent.length,1)
})
test('All three states isolate pending and completed turns',()=>{
  const s=createSession('admiral')
  const old=s.begin('请稍等')
  for (const mode of ['guardian','partner','admiral']){
    s.select(mode)
    const turn=s.begin('你在吗')
    assert.deepEqual(turn.recent,[])
    assert.ok(turn.finish(mode,'soft'))
  }
  assert.ok(old.signal.aborted)
  assert.equal(old.finish('过期','think'),false)
  for (const mode of Object.keys(modes)){
    s.select(mode)
    assert.deepEqual(s.begin('继续').recent.map(t=>t.text),[mode])
  }
})
test('Each scene has source cues and two distinct turns in all three states',()=>{
  assert.equal(scenes.length,10)
  for(const scene of scenes){
    assert.equal(scene.turns.length,2)
    assert.ok(scene.refs.length && scene.refs.every(id=>Number.isInteger(id)&&id>=1&&id<=24))
    for(const {user,responses} of turnsFor(scene)){
      assert.ok(user)
      assert.equal(new Set(Object.values(responses)).size,3)
      for(const mode of Object.keys(modes)){
        assert.ok(scene.nuance[mode])
        assert.match(responses[mode],/^(care|think|bright|soft|smile)\|[^|]+$/)
      }
    }
  }
})
// Optional read-only check with the host's exported context builder.
if(process.env.MATE_MESSAGES) test('Mainline assembles only this mode and its turns',async()=>{
  const {buildMessages}=await import(pathToFileURL(process.env.MATE_MESSAGES))
  const s=createSession()
  const seen=new Set()
  for(const mode of ['partner','admiral','guardian','partner','admiral']){
    s.select(mode)
    const request=s.begin('我回来了')
    const built=buildMessages({
      input:{text:'我回来了',language:'zh'},
      state:{mate:{name:'白银'},saved:[],recent:request.recent},
      profile:{systemPrompt:request.systemPrompt,memory:{recentTurns:6,savedLimit:0,notes:[]}},
      sources:{describe:()=>({observations:[]})}
    })
    assert.ok(built.prompt[0].content.includes('白银'))
    assert.ok(built.prompt[0].content.includes(modes[mode].guidance))
    const responses=built.prompt.filter(x=>x.role==='assistant').map(x=>x.content)
    assert.deepEqual(responses,seen.has(mode)?['[smile]'+mode+'-reply']:[])
    request.finish(mode+'-reply','smile')
    seen.add(mode)
  }
})
