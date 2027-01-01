import assert from 'node:assert/strict'
import test from 'node:test'
import { muxMp4, tidyAvc } from '../src/lib/mp4.ts'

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

const unit = (...bytes) => [0, 0, 0, bytes.length, ...bytes]

test('les réglages portés par la première image remplacent une description fautive', () => {
	const sps = [0x67, 0x42, 0xc0, 0x28, 9], pps = [0x68, 7], picture = [0x65, 1, 2]
	const samples = [{ data: new Uint8Array([...unit(...sps), ...unit(...pps), ...unit(...picture)]), key: true }, { data: new Uint8Array(unit(0x41, 5)), key: false }]
	const tidy = tidyAvc(samples, new Uint8Array([1, 0x42, 0xc0, 0x28, 3, 1, 0, 6, 0x67, ...sps]))
	assert.deepEqual([...tidy.avcc], [1, 0x42, 0xc0, 0x28, 0xff, 0xe1, 0, 5, ...sps, 1, 0, 2, ...pps])
	assert.deepEqual([...tidy.samples[0].data], unit(...picture))
	assert.equal(tidy.samples[1], samples[1])
})

test('sans réglages dans les images, la description de l’encodeur reste', () => {
	const samples = [{ data: new Uint8Array(unit(0x65, 1)), key: true }], description = new Uint8Array([1, 66])
	assert.equal(tidyAvc(samples, description).avcc, description)
	assert.equal(tidyAvc(samples, description).samples, samples)
})
