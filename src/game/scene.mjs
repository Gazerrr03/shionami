import seaside from '../../assets/scenes/seaside-home/scene.json' with { type: 'json' }

// Stairs, locomotion and activities still implement this house's seven places.
// Adding a new floor plan needs a controller and a walk-through, not just a URL.
export function validateScene(value) {
  if (value?.id !== 'seaside-home' || value.version !== 1 || !/^\/models\/[a-zA-Z0-9_/-]+\.glb$/.test(value.model))
    throw Error('Unsupported scene or model')
  for (const key of ['covers', 'day', 'night'])
    if (!/^\/art\/[a-zA-Z0-9_-]+\.webp$/.test(value.art?.[key])) throw Error('Missing scene art ' + key)
  for (const key of ['cup', 'guitar', 'chime'])
    if (typeof value.nodes?.[key] !== 'string' || !value.nodes[key].trim()) throw Error('Missing scene node ' + key)
  if (new Set([value.nodes.cup, value.nodes.guitar, value.nodes.chime]).size !== 3) throw Error('Duplicate scene nodes')
  const places = ['room', 'deck', 'studio', 'atelier', 'laundry', 'garden', 'coast']
  if (Object.keys(value.locations ?? {}).length !== places.length) throw Error('Unexpected scene locations')
  for (const key of places) {
    const point = value.locations[key]
    if (![point?.feet, point?.partner].every(p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)) ||
        ![point?.label, point?.line, point?.description].every(s => typeof s === 'string' && s.trim()))
      throw Error('Invalid scene location ' + key)
  }
  if (!value.passages || !Object.values(value.passages).every(s => typeof s === 'string' && s.trim()))
    throw Error('Invalid scene passages')
  return value
}

export const scene = validateScene(seaside)
