import * as T from 'three'
import { locations } from '../game/home'
import type { Turn } from '../app/conversation'

// Only the place, date and sky are printed. The user's words stay out of
// textures, screenshots of the table and exported assets.
export function postcard(scene: T.Scene, dusk: T.Texture, stars: T.Texture) {
  const paper = document.createElement('canvas')
  paper.width = 576
  paper.height = 400
  const g = paper.getContext('2d')!
  const map = new T.CanvasTexture(paper)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const mesh = new T.Mesh(new T.PlaneGeometry(0.207, 0.144), new T.MeshBasicMaterial({ map }))
  mesh.rotation.set(-Math.PI / 2, 0, Math.PI / 2 - 0.21)
  mesh.position.set(-2.522, 3.476, -0.251)
  mesh.visible = false
  scene.add(mesh)
  let shown = ''
  function update(turn?: Turn) {
    mesh.visible = !!turn
    if (!turn) {
      shown = ''
      return
    }
    if (turn.id === shown) return
    shown = turn.id
    g.fillStyle = turn.night ? '#d8dfea' : '#ffe9c7'
    g.fillRect(0, 0, 576, 400)
    const sky = (turn.night ? stars : dusk).image as HTMLImageElement
    g.drawImage(sky, 0, 0, sky.width, sky.height, 18, 18, 540, 294)
    g.fillStyle = turn.night ? '#173259' : '#366482'
    g.fillRect(18, 241, 540, 72)
    g.fillStyle = turn.night ? '#081f3a' : '#21485b'
    g.beginPath()
    g.moveTo(18, 231)
    g.lineTo(112, 198)
    g.lineTo(280, 264)
    g.lineTo(18, 276)
    g.fill()
    g.fillRect(118, 122, 24, 91)
    g.fillRect(112, 114, 36, 10)
    g.fillStyle = '#fff3b4'
    g.fillRect(118, 125, 24, 18)
    g.fillStyle = '#fff6de'
    for (let i = 0; i < 7; i++)
      g.fillRect(298 + Math.sin(i * 4) * 47, 252 + i * 8, 38 + 27 * Math.cos(i * 3), 2.6)
    const d = new Date(turn.at)
    g.fillStyle = '#283e53'
    g.font = 'bold 30px serif'
    g.fillText(turn.place === 'kazemachi' ? '風待町' : locations[turn.place].label, 29, 368)
    g.font = '26px monospace'
    g.fillText([d.getFullYear(), d.getMonth() + 1, d.getDate()].join(' . '), 125, 367)
    g.fillStyle = '#b35138'
    g.font = '42px serif'
    g.fillText('★', 497, 372)
    map.needsUpdate = true
  }
  return { mesh, update }
}
