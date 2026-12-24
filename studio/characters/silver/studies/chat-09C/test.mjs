import {test} from 'node:test'
import assert from 'node:assert/strict'
import {messages,unpack} from './persona.mjs'
const base={user:'你在画什么？',mode:'guardian',recent:[],notes:[],art:'original'}
test('Keep the visitor’s painting separate from the canvas in the room',()=>{
 for(const mode of ['guardian','partner','admiral']){
   const recent=[{user:'我把画叫作《薄雾》。',text:'名字很好听。'}]
   const m=messages({...base,mode,recent,user:'刚才那幅画叫什么？'})
   assert.doesNotMatch(m[0].content,/灯塔|暮海|雪峰/)
   assert.match(m[1].content,/《薄雾》/)
   assert.match(m.at(-1).content,/《薄雾》\n刚才那幅画叫什么/)
   assert.match(messages({...base,mode})[0].content,/灯塔/)
   assert.match(messages({...base,mode,user:'窗外是什么？'})[0].content,/雪峰/)
 }
})
test('Only repeat unambiguous titles mentioned by the visitor within the retained history',()=>{
 const user='你还记得那幅画叫什么吗？'
 const ask=(...lines)=>messages({...base,user,recent:lines.map(user=>({user,text:'我猜是《别的名字》。'}))}).at(-1).content
 assert.equal(ask('还没想好。'),user)
 assert.equal(ask('画叫《旧名》。','改名了。'),user)
 assert.equal(ask('画叫《旧名》。','改叫《新名》还是《另一个》？'),user)
 assert.match(ask('画叫《旧名》。','改叫《新名》。'),/^.*《新名》\n/)
})
test('Separate modes, local scene, no scripted example memories',()=>{
 const prompts=['guardian','partner','admiral'].map(mode=>messages({...base,mode})[0].content)
 for(const p of prompts){
   assert.match(p,/雪山画室/);assert.doesNotMatch(p,/上回的草莓|海边小屋|{{mate/)
 }
 assert.match(prompts[0],/监护/)
 assert.match(prompts[1],/已确认彼此的心意/)
 assert.match(prompts[2],/千之帝国/)
 assert.match(messages({...base,art:'sea'})[0].content,/青蓝/)
 assert.match(messages({...base,art:'light'})[0].content,/岸上的灯更亮/)
})
test('Recent messages keep their roles. Notes are opt-in and data only',()=>{
 const recent=[{user:'我给小猫取名杏子',text:'杏子，很好听。'}]
 const m=messages({...base,recent,notes:['要画溪水']})
 assert.deepEqual(m.map(x=>x.role),['system','user','assistant','user'])
 assert.match(m[0].content,/要画溪水/)
 assert.doesNotMatch(messages(base)[0].content,/要画溪水|杏子/)
 assert(!messages({...base,recent:Array(6).fill({user:'字'.repeat(480),text:'答'})}).some((t,i)=>i>5))
})
test('Reject malformed turns or mode, bound context size, separate mood',()=>{
 for(const bad of [{mode:'constructor'},{art:'__proto__'},{user:''},{notes:Array(4).fill('a')},{user:'a'.repeat(601)},{recent:[{}]}])
   assert.throws(()=>messages({...base,...bad}))
 assert.deepEqual(unpack('[care]好。\n你：下一句'),{mood:'care',text:'好。'})
 assert.throws(()=>unpack('<think>unfinished'))
})
