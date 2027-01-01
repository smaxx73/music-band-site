import assert from 'node:assert/strict'
import test from 'node:test'
import { MAX_FRAMES, MAX_FRAME_BYTES, frameHeader, readFrames } from '../src/lib/frame-pack.ts'

const jpeg = (...rest) => new Uint8Array([0xff, 0xd8, ...rest])
const pack = (...frames) => new Uint8Array(frames.flatMap(([repeat, data]) => [...frameHeader(repeat, data.length), ...data]))
async function* cut(bytes, size) { for (let i = 0; i < bytes.length; i += size) yield bytes.subarray(i, i + size) }
const read = async (bytes, size = 5) => { const out = []; for await (const f of readFrames(cut(bytes, size))) out.push([f.repeat, [...f.jpeg]]); return out }

test('les images se relisent, quel que soit le découpage de l’envoi', async () => {
	const frames = [[1, jpeg(1, 2, 3)], [40, jpeg(4, 5)], [2, jpeg(...Array(30).fill(7))]]
	for (const size of [1, 3, 8, 13, 1000]) assert.deepEqual(await read(pack(...frames), size), frames.map(([r, d]) => [r, [...d]]))
})

test('un paquet tronqué, vide, trop long ou qui n’est pas fait d’images est refusé', async () => {
	await assert.rejects(read(pack([1, jpeg(1, 2, 3)]).subarray(0, 10)), /incomplet/)
	await assert.rejects(read(new Uint8Array()), /incomplet/)
	await assert.rejects(read(pack([MAX_FRAMES, jpeg(1, 2)], [1, jpeg(1, 2)])), /trop d’images/)
	await assert.rejects(read(pack([0, jpeg(1, 2)])), /trop d’images/)
	await assert.rejects(read(frameHeader(1, MAX_FRAME_BYTES + 1)), /trop lourde/)
	await assert.rejects(read(pack([1, new Uint8Array([1, 2, 3, 4])])), /illisible/)
})
