import test from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { active } from '../server/project.mjs'
import { publishedVoice } from '../server/voice-package.mjs'
import { voiceFiles, referenceId } from '../server/voices.mjs'

function clean(t) {
  const root = mkdtempSync(join(tmpdir(), 'shionami-voices-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  cpSync('assets/mates/whale-01', join(root, 'assets/mates/whale-01'), { recursive: true })
  return root
}

test('a clean install resolves both approved recordings without model weights or personal files', t => {
  const root = clean(t)
  for (const [language, label] of [['zh', '中文'], ['ja', '日语']]) {
    const selected = voiceFiles(active.mate, language, root, '')
    assert.equal(selected.source, 'bundled')
    assert.ok(selected.audio.endsWith('少女音色-' + label + '.wav'))
    assert.ok(referenceId(selected.audio, selected.meta))
    const override = join(root, '.local/voices/whale-01', active.mate.voices[language].id)
    mkdirSync(override, { recursive: true })
    assert.equal(voiceFiles(active.mate, language, root, '').source, 'local')
  }
})

test('a local override cannot hide corrupt or redirected publication files', t => {
  const root = clean(t)
  const { meta, audio } = voiceFiles(active.mate, 'zh', root, '')
  const spec = JSON.parse(readFileSync(meta))
  const verify = () => publishedVoice(active.mate, 'zh', root)
  for (const change of [
    { audio: '../other.wav' }, { distribution: 'team' }, { language: 'ja' },
    { id: 'other' }, { engine: 'other' }, { ref_text: '' }, { sampleRate: 8000 },
  ]) {
    writeFileSync(meta, JSON.stringify({ ...spec, ...change }))
    assert.throws(verify, /Invalid/)
    assert.equal(voiceFiles(active.mate, 'zh', root, '').source, 'invalid')
  }
  writeFileSync(meta, JSON.stringify(spec))
  mkdirSync(join(root, '.local/voices/whale-01', spec.id), { recursive: true })
  writeFileSync(audio, 'wrong recording')
  assert.equal(voiceFiles(active.mate, 'zh', root, '').source, 'local')
  assert.throws(verify, /checksum/)
  rmSync(audio)
  assert.throws(verify, /ENOENT/)
  symlinkSync(join(dirname(meta), 'voice.json'), audio)
  assert.throws(verify, /Redirected/)
  const mate = structuredClone(active.mate)
  delete mate.voices.zh.bundled
  assert.equal(publishedVoice(mate, 'zh', root), undefined)
})
