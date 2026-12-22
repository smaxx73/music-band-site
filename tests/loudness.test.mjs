import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { measureLoudness } from '../src/lib/server/ffmpeg.ts'

test('FFmpeg mesure la crête et le niveau après traitement', async t => {
	const dir = mkdtempSync(join(tmpdir(), 'band-loudness-'))
	t.after(() => rmSync(dir, { recursive: true }))
	const path = join(dir, 'tone.wav')
	execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=1000:duration=4', path])
	const original = await measureLoudness(path, { truePeak: true, background: true })
	assert.ok(Number.isFinite(original?.truePeakDbtp))
	assert.ok(Number.isFinite(original?.lraLu))
	const filtered = await measureLoudness(path, { filters: ['volume=-6dB'] })
	assert.equal(filtered?.truePeakDbtp, null)
	assert.ok(Math.abs(original.integratedLufs - filtered.integratedLufs - 6) < 0.2)
})
