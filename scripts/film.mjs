// Blender uses Z up. Convert only at this boundary and keep the same
// meshes, hand shapes and lip curves as the interactive version.
import { existsSync } from 'node:fs'
import { presetPath, preset } from '../server/speech.mjs'
import { lipTrack } from '../src/game/lips.ts'

export const windowLines = [
  { text: '这首，弹给你听。', mood: 'soft' },
  { text: '最后一个音，留给风。', mood: 'smile' },
]

export const vector = (v) => [v.x, -v.z, v.y]

export function soundtrack(voices, fps) {
  const clips = voices.map(({ frame, line }) => {
    const wav = preset(line)
    const pcm = wav
      ? Float32Array.from(
          new Int16Array(wav.buffer.slice(wav.byteOffset + 44, wav.byteOffset + wav.byteLength)),
          (v) => v / 32768,
        )
      : new Float32Array()
    const rate = wav?.readUInt32LE(24) || 44100
    return {
      frame,
      name: line.text,
      path: wav ? presetPath(line) : null,
      duration: pcm.length / rate,
      track: lipTrack(pcm, rate),
    }
  })

  function speak(body, f) {
    const voice = clips.find((c) => f >= c.frame && f < c.frame + c.duration * fps)
    const index = voice ? Math.round(((f - voice.frame) / fps) * voice.track.framesPerSecond) : 0
    body.amplitude = voice?.track.open[index] ?? 0
    body.rounding = voice?.track.round[index] ?? 0.28
    body.speaking = !!voice
  }
  return {
    speak,
    voices: clips
      .filter((c) => c.path && existsSync(c.path))
      .map(({ name, frame, path, track }) => ({ name, frame, path, gain: track.gain })),
  }
}

export function motion(model) {
  const tracks = {}
  function sample(node) {
    if (node === model) return
    const o = node.name === 'DeepSeek' ? model : node
    const q = o.quaternion
    const changes = {
      location: vector(o.position),
      rotation_quaternion: [q.w, q.x, -q.z, q.y],
      scale: [o.scale.x, o.scale.z, o.scale.y],
    }
    for (const [key, i] of Object.entries(node.morphTargetDictionary || {})) {
      changes['key.' + key] = [node.morphTargetInfluences[i]]
    }
    const props = (tracks[node.name] ??= {})
    for (const [name, value] of Object.entries(changes)) {
      const arr = (props[name] ??= [])
      arr.push(value.map((n) => +n.toFixed(6)))
    }
  }

  function finish() {
    for (const props of Object.values(tracks)) {
      for (const [name, arr] of Object.entries(props)) {
        if (arr.every((vec) => vec.every((v, index) => v === arr[0][index])))
          props[name] = arr.slice(0, 1)
      }
    }

    return tracks
  }
  return { sample, finish }
}
