import test from 'node:test'
import assert from 'node:assert/strict'
import {setTimeout as wait} from 'node:timers/promises'
import {createRoadSync} from '../../Scripts/LevelControl/Web/City/road-sync.js'

function setup(){
 const sent=[],accepted=[],errors=[]
 const sync=createRoadSync({delay:1,refresh(){},
  send:()=>new Promise((resolve,reject)=>sent.push({resolve,reject})),
  accept:result=>accepted.push(result),fail:e=>errors.push(e.code)})
 return {sync,sent,accepted,errors}
}

test('多次输入只发送末次，同一版本的状态轮询不重复提交',async()=>{
 const {sync,sent,accepted}=setup()
 sync.update(0);sync.update(1);sync.update(2)
 assert.equal(sync.pending,true)
 await wait(12)
 assert.equal(sent.length,1)
 sent[0].resolve(2)
 await wait(1)
 sync.update(2)
 await wait(12)
 assert.deepEqual(accepted,[2])
 assert.equal(sent.length,1)
 assert.equal(sync.pending,false)
})
test('正在生成时允许继续改，忽略旧回读并串行补发最新一笔',async()=>{
 const {sync,sent,accepted}=setup()
 sync.update(0)
 await wait(12)
 sync.update(1);sync.update(2)
 await wait(12)
 assert.equal(sent.length,1)
 sent[0].resolve(0)
 await wait(1)
 assert.equal(sent.length,2)
 sent[1].resolve(2)
 await wait(1)
 assert.deepEqual(accepted,[2])
})
test('关闭联动后丢弃计时器和已在途回执',async()=>{
 const {sync,sent,accepted}=setup()
 sync.update(1)
 await wait(12)
 sync.update(2);sync.update(null)
 sent[0].resolve(1)
 await wait(12)
 assert.equal(sent.length,1)
 assert.deepEqual(accepted,[])
 assert.equal(sync.pending,false)
})
test('超时不自动重发，旧票据被新编辑正常替换时可以继续',async()=>{
 const {sync,sent,errors}=setup()
 sync.update(0)
 await wait(12)
 sync.update(1)
 sent[0].reject({code:'INVALID_PREVIEW'})
 await wait(12)
 sync.update(2)
 sent[1].reject({code:'RECEIPT_TIMEOUT'})
 await wait(12)
 assert.equal(sent.length,2)
 assert.deepEqual(errors,['RECEIPT_TIMEOUT'])
 assert.equal(sync.pending,false)
})
