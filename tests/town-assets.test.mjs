import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { townAssets } from '../server/town-assets.mjs'
import { format } from '../server/vista/manifest.mjs'

test('an open game picks up only a complete VR cache for its startup map', () => {
  mkdirSync('.work',{recursive:true})
  const root=realpathSync(mkdtempSync('.work/test-vista-'))
  const town=join(root,'.work/kaze/town')
  mkdirSync(town,{recursive:true})
  const map=revision=>writeFileSync(join(town,'map.json'),JSON.stringify({revision}))
  map('a'.repeat(64))
  writeFileSync(join(town,'world.json'),JSON.stringify({meshes:{tree:['garden']}}))
  for (const key of ['streets.json','navigation.json','sora.png','yoizora.png','surfaces.png','lettering.png','ripples.png','garden.kz'])
    writeFileSync(join(town,key),'{}')
  const send=townAssets(root)
  function read(name) {
    let value, status = 200
    send({method:'HEAD'},{
      setHeader(){}, writeHead(code){status=code},
      end(data){value=data ? JSON.parse(data).vista : status},
    },name)
    return value
  }
  assert.equal(read('now.json'),undefined)
  function prepare(revision) {
    const dest=join(town,'..',format,revision)
    mkdirSync(dest,{recursive:true})
    const bytes={}
    function put(key,content) {
      const value=typeof content==='number'?Buffer.alloc(content):JSON.stringify(content)
      writeFileSync(join(dest,key),value)
      bytes[key]=value.length
    }
    put('index.json',{revision,vertices:1,indices:12,atlas:{dim:1,height:1}})
    put('walk-index.json',{revision,count:1,refs:1,words:2})
    put('walk-cells.bin',16)
    put('walk-faces.bin',16)
    put('groves.bin',4)
    put('spans.json',{})
    put('cache.bin',32)
    return ()=>put('ready.json',{format,revision,bytes})
  }
  map('b'.repeat(64))
  prepare('b'.repeat(64))()
  assert.equal(read('now.json'),undefined)
  assert.equal(read('vr/cache.bin'),404)
  map('a'.repeat(64))
  const finish=prepare('a'.repeat(64))
  assert.equal(read('now.json'),undefined)
  assert.equal(read('vr/cache.bin'),404)
  finish()
  assert.equal(read('now.json'),'a'.repeat(64))
  assert.equal(read('vr/cache.bin'),200)
  assert.equal(read('vr/ready.json'),404)
})
