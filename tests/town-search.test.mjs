import test from 'node:test'
import assert from 'node:assert/strict'
import { placeIndex, matching, searchTerm } from '../studio/engine/city-search.mjs'
import { routeIndex } from '../studio/engine/city-routes.mjs'

const streets = {
  nodes: [[0,0,0],[1,0,0],[12,0,0],[39,0,0],[50,0,0]],
  links: [[0,1,1,20],[0,2,12,12],[0,3,39,40],[0,4,50,52]],
  sites: {
    '00N155-4':[0,'home','小川邸'],
    '00N155-3':[1,'book','坂の文庫'],
    market:[2,'market','魚市場'],
    cafe:[3,'cafe','朝の珈琲'],
    library:[4,'library','海辺の図書館'],
  },
}
const world = { houses:[
  { id:'00N155-4', name:'小川邸', district:'西岬' },
  { id:'00N155-3', name:'坂の文庫', district:'西岬' },
]}
const origin = routeIndex(streets)({node:0, metres:3, seconds:4, path:[[-3,0,0],[0,0,0]]})
const places = placeIndex(world,streets).map(s => ({...s,seconds:origin.time[s.node]}))
const find = text => matching(places,text).map(s => s.id)

test('a spoken category retains all shops ordered by walking cost including crossings', () => {
  for (const q of ['商店','商铺','我想要去附近的商店逛逛。','请帮我搜一下最近的商店','上店','去购物'])
    assert.deepEqual(find(q),['market','00N155-3'],q)
  assert.equal(origin.route('market').metres,origin.distance[2])
  assert.deepEqual(origin.route('market').path[0],[-3,0,0])
  assert.deepEqual(find('西岬的商店'),['00N155-3'])
  assert.deepEqual(find('看看坂の文庫'),['00N155-3'])
})
test('search normalizes partial door numbers, signs and spoken numbers without changing route ids', () => {
  for (const q of ['００ｎ１５５','零零恩幺五五','00N 155','155'])
    assert.deepEqual(find(q),['00N155-4','00N155-3'])
  assert.deepEqual(find('00N155-4'),['00N155-4'])
  assert.deepEqual(find('西岬小川'),['00N155-4'])
  assert.deepEqual(find('西岬'),['00N155-4','00N155-3'])
  assert.deepEqual(find('风待町图书馆'),['library'])
  assert.deepEqual(find('図書館'),['library'])
  assert.deepEqual(find('咖非店'),['cafe'])
  assert.deepEqual(find('图书管'),['library'])
  assert.deepEqual(find('鱼市'),['market'])
})
test('failed searches stay empty, clearing restores the public directory', () => {
  assert.deepEqual(find('00N155-9'),[])
  assert.deepEqual(find('不存在的商店'),[])
  assert.deepEqual(find('我想去'),[])
  assert.deepEqual(find(''),['market','00N155-3','cafe','library'])
  assert.equal(searchTerm('请帮我找附近的咖啡馆好吗？'),'咖啡馆')
})
