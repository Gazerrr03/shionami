import assert from 'node:assert/strict'
import test from 'node:test'
import { Object3D } from 'three'
import { HairMotion } from '../src/game/deepseek-hair.ts'

test('hair catches up after a stop at 30/72/120 Hz, does not explode after a cut, yields to pats',()=>{
  const peak=[]
  for(const fps of [30,72,120]){
    const head=new Object3D(), motion=new HairMotion(), c=motion.channels
    for(let i=0;i<fps*2;i++){
      head.position.z=2.5*Math.min(i/fps,1)
      motion.step(head,1/fps,{curl:.8,fins:.8},i>fps?1:0)
      if(i===fps) {
        peak.push(c.Wake3.pitch)
        assert(c.Wake5.roll>0 && c.Wake1.roll<0)
        assert(c.FinL.roll>0 && c.Curl.roll<0)
      }
    }
    assert(Math.abs(c.Wake3.pitch)<.002)
    assert(c.Curl.roll>0 && c.FinL.roll<0)
    head.position.z+=6
    motion.step(head,1/fps)
    for(const s of Object.values(c)){
      assert.equal(s.pitch,0)
      assert.equal(s.roll,0)
    }
  }
  assert(Math.min(...peak)>.1 && Math.max(...peak)-Math.min(...peak)<.01)
})
