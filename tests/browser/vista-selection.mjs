import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { selectionStream } from '../../src/town/vista/selection.mjs'

// Verify XYZ at every indexed corner, independently of the runtime's weld.
// Use odd block lengths here to exercise indices split across network pages.
export function verifySelection(index,dir) {
  const bytes=readFileSync(join(dir,'cache.bin'))
  const raw=new Uint32Array(bytes.buffer,bytes.byteOffset,bytes.length/4)
  const cpu=selectionStream(index), base=index.vertices*5
  for(let k=0;k<base;k+=65537*5)
    cpu.vertices(k/5,raw.subarray(k,Math.min(base,k+65537*5)))
  for(let k=base;k<raw.length;k+=1048573)
    cpu.indices((k-base)*4,raw.subarray(k,k+1048573))
  cpu.finish()
  let after=0, corners=0, short=0
  for(const [key,g] of Object.entries(index.geo)) {
    const [offset,n]=g.level[0], at=base+offset/4
    const xyz=new Uint32Array(g.positions.buffer), ids=g.triangles
    assert.equal(ids.length,n)
    assert.equal(ids instanceof Uint16Array,xyz.length/3<=65535)
    short+=Number(ids instanceof Uint16Array)
    for(let j=0;j<n;j++) {
      const src=raw[at+j]*5,dst=ids[j]*3
      if(xyz[dst]!==raw[src] || xyz[dst+1]!==raw[src+1] || xyz[dst+2]!==raw[src+2])
        throw Error('Position mismatch '+key+' at '+j)
    }
    after+=ids.byteLength+xyz.byteLength
    corners+=n
  }
  const before=index.vertices*12+corners*4
  console.log('Exact pick geometry',{meshes:Object.keys(index.geo).length,short,corners,before,after})
  assert.ok(after<before)
}
