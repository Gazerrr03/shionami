// Apply angular velocity, not a fixed angle per joystick event. Give the
// centre a soft response for reading signs and aligning with stairs.
export function stickYaw(axis: number, dt: number) {
  const u = Math.min(1, Math.max(0, (Math.abs(axis) - .18) / .82))
  return -Math.sign(axis) * u * (.35 + .65*u) * Math.PI * .42 * Math.min(.05, dt)
}
