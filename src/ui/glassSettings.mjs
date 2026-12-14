// Percentages on a 0–100 scale. The midpoint reproduces the original material.
export const defaultGlass = Object.freeze({ transparency: 50, blur: 50, highlight: 50 })
export const glassKeys = Object.keys(defaultGlass)

export function validGlass(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === glassKeys.length &&
    glassKeys.every(key => Object.hasOwn(value, key) && Number.isInteger(value[key]) &&
      value[key] >= 0 && value[key] <= 100)
}

export function sameGlass(a, b) {
  return glassKeys.every(key => a[key] === b[key])
}
