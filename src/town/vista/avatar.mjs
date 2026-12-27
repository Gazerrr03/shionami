import { BufferAttribute } from 'three'

// The face and its 59 blend shapes, eyes, mouth, hair glints and fine head ink
// are always full detail. Use a separate worker before first appearance to
// avoid stalls during a walk, without modifying anything on disk.
export async function dress(actor, signal, canvas) {
  const jobs = [],
    meshes = [],
    transfers = []
  let before = 0
  actor.traverse(o => {
    const g = o.geometry
    if (!o.isSkinnedMesh || !g.index || g.groups.length || Array.isArray(o.material)) return
    before += g.index.count
    if (
      g.index.count < 30000 ||
      g.morphAttributes.position?.length > 1 ||
      /Face|Hairstyle|^Hair_|^Head_/.test(o.name)
    )
      return
    const { position: p, normal: n, uv } = g.attributes
    const points = new Float32Array(p.count * 3),
      features = new Float32Array(p.count * 5)
    for (let i = 0; i < p.count; i++) {
      points[i * 3] = p.getX(i)
      points[i * 3 + 1] = p.getY(i)
      points[i * 3 + 2] = p.getZ(i)
      if (n) {
        features[i * 5] = n.getX(i)
        features[i * 5 + 1] = n.getY(i)
        features[i * 5 + 2] = n.getZ(i)
      }
      if (uv) {
        features[i * 5 + 3] = uv.getX(i)
        features[i * 5 + 4] = uv.getY(i)
      }
    }
    const indices = Uint32Array.from(g.index.array)
    const ratio = /Bodice|Sleeves|Skirt_1/.test(o.name)
      ? 0.09
      : /Locks|lace|Headband|Skirt_2/.test(o.name)
        ? 0.16
        : 0.25
    jobs.push({ points, features, indices, ratio })
    meshes.push(o)
    transfers.push(points.buffer, features.buffer, indices.buffer)
  })
  if (!jobs.length) return
  const worker = new Worker(new URL('./tailor.mjs', import.meta.url), { type: 'module' })
  try {
    const result = await new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      worker.onmessage = ({ data }) => (data.error ? reject(Error(data.error)) : resolve(data.result))
      worker.onerror = e => reject(Error(e.message))
      worker.postMessage(jobs, transfers)
    })
    let after = before
    for (const [i, indices] of result.entries()) {
      if (!indices) continue
      const { geometry, material } = meshes[i]
      after += indices.length - geometry.index.count
      const Type = geometry.index.array.constructor
      geometry.setIndex(new BufferAttribute(new Type(indices), 1))
      if (/Lace/.test(material.name)) material.forceSinglePass = true
    }
    canvas.dataset.avatarFaces = [before / 3, after / 3].join(',')
  } finally {
    worker.terminate()
  }
}
