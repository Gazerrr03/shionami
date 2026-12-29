import assert from 'node:assert/strict'
import { test } from 'node:test'
import { encodeTileFrames, surfaceTag } from '../server/vista/tile-frames.mjs'

function triangle(points, tags) {
  const v = new Float32Array(6 * points.length)
  const bytes = new Uint8Array(v.buffer)
  const words = new Uint32Array(5 * points.length)
  for (const [i, point] of points.entries()) {
    v.set(point, i * 6)
    bytes[i * 24 + 23] = tags[i]
    words[i * 5 + 3] = 0x34003800
    words[i * 5 + 4] = (tags[i] << 24) | 0xaabbcc
  }
  return { v, words }
}

test('tile frames keep pigment, encode each major axis and recover the original occluder tag', () => {
  const [x, y, z] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
  for (const [axis, a, b] of [[0, y, z], [1, z, x], [2, x, y]]) {
    for (const indices of [[0, 1, 2], [0, 2, 1]]) {
      const { v, words } = triangle([[0, 0, 0], a, b], [13, 13, 13])
      encodeTileFrames(v, indices, words)
      for (const offset of [0, 5, 10]) {
        assert.equal(words[offset + 3], 0)
        assert.equal(words[offset + 4] & 0xffffff, 0xaabbcc)
        const packed = words[offset + 4] >>> 24
        assert.equal(packed, (axis + 4) * 16 + 13)
        assert.equal(surfaceTag(packed), 13)
      }
    }
  }
})

test('sloped frames use signed half precision and ties-to-even at shared corners', () => {
  // z = x/2 - y/4, normalized to major z. The midpoint above 0.5 rounds to even.
  const { v, words } = triangle([[0, 0, 0], [1, 0, 0.5 + 1 / 4096], [0, 1, -0.25]], [6, 6, 6])
  encodeTileFrames(v, [0, 1, 2], words)
  assert.equal(words[3], 0x3400b800)
  assert.equal(words[4] >>> 24, 102)
})

test('plain, printed, mixed, glass, emissive, foliage and degenerate faces retain authored UVs', () => {
  for (const tags of [[0,0,0], [16,16,16], [18,18,18], [17,17,17], [21,21,21], [5,6,5], [20,20,20]]) {
    const { v, words } = triangle([[0, 0, 0], [0, 1, 0], [0, 0, 1]], tags)
    const saved = words.slice()
    encodeTileFrames(v, [0, 1, 2], words)
    assert.deepEqual(words, saved)
  }
  const { v, words } = triangle([[0, 0, 0], [0, 1, 0], [0, 2, 0]], [2, 2, 2])
  const saved = words.slice()
  encodeTileFrames(v, [0, 1, 2], words)
  assert.deepEqual(words, saved)
  for (const tag of [0, 16, 20, 27, 28, 39, 40, 43]) assert.equal(surfaceTag(tag), tag)
})

test('reject unsplit corners shared by perpendicular tile planes', () => {
  const { v, words } = triangle([[0,0,0], [1,0,0], [0,1,0], [0,0,1]], [2,2,2,2])
  assert.throws(() => encodeTileFrames(v, [0,1,2,0,2,3], words), /shared/)
})
