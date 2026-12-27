import { createElement } from 'lucide'

export function icon(node, size = 21) {
  return createElement(node, { width: size, height: size, 'stroke-width': 1.65, 'aria-hidden': 'true' })
}
export function el(host, tag, cls, value = '') {
  const node = document.createElement(tag)
  node.className = cls
  node.textContent = value
  host.append(node)
  return node
}
export function button(host, label, fn, glyph) {
  const b = el(host, 'button', '')
  b.type = 'button'
  b.setAttribute('aria-label', label)
  if (glyph) b.append(icon(glyph))
  b.onclick = fn
  return b
}
