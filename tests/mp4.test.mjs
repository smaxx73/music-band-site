import assert from 'node:assert/strict'
import test from 'node:test'
import { muxMp4 } from '../src/lib/mp4.ts'

/** Les boîtes d'un niveau : type → contenu. */
function boxes(bytes, from = 0) {
	const found = {}
	for (let at = from; at < bytes.length;) {
		const view = new DataView(bytes.buffer, bytes.byteOffset + at)
		const size = view.getUint32(0)
		assert.ok(size >= 8 && at + size <= bytes.length, 'taille de boîte')
		found[String.fromCharCode(...bytes.subarray(at + 4, at + 8))] = { at, body: bytes.subarray(at + 8, at + size) }
		at += size
	}
	return found
}
const words = (b) => Array.from({ length: Math.floor(b.length / 4) }, (_, i) => new DataView(b.buffer, b.byteOffset).getUint32(i * 4))

for (const count of [7, 60, 75]) {
	test(`${count} images : chacune se retrouve à l'adresse que dit l'index`, () => {
		const samples = Array.from({ length: count }, (_, i) => ({ data: new Uint8Array(i % 9 + 3).fill(i + 1), key: i % 60 === 0 }))
		const file = muxMp4({ samples, avcc: new Uint8Array([1, 66, 224, 40]), width: 1080, height: 1920, fps: 30 })
		const top = boxes(file)
		assert.deepEqual(Object.keys(top), ['ftyp', 'moov', 'mdat'])
		const stbl = ['trak', 'mdia', 'minf', 'stbl'].reduce((b, type) => boxes(b[type].body), boxes(top.moov.body))
		const sizes = words(stbl.stsz.body).slice(3), offsets = words(stbl.stco.body).slice(2), runs = words(stbl.stsc.body).slice(2)
		assert.deepEqual(sizes, samples.map((s) => s.data.length))
		assert.deepEqual(words(stbl.stss.body).slice(2), samples.flatMap((s, i) => (s.key ? [i + 1] : [])))
		let n = 0
		offsets.forEach((start, chunk) => {
			let inside = 0
			for (let r = 0; r < runs.length; r += 3) if (chunk + 1 >= runs[r]) inside = runs[r + 1]
			for (let at = start; inside > 0; inside--, n++) {
				assert.deepEqual([...file.subarray(at, at + sizes[n])], [...samples[n].data])
				at += sizes[n]
			}
		})
		assert.equal(n, count)
	})
}
