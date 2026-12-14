export function limit(value: number | undefined, min = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(1, value)) : 0
}
