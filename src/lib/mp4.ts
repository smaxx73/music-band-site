// Une piste vidéo H.264 rangée dans un fichier MP4 : le navigateur sait encoder des images, pas écrire le fichier qui les
// porte. Juste ce qu'il faut pour une vidéo muette à cadence fixe, l'index en tête pour qu'elle se lise sans tout charger.

export type Mp4Sample = { data: Uint8Array; key: boolean }

const u16 = (...values: number[]) => new Uint8Array(values.flatMap((v) => [(v >> 8) & 255, v & 255]))
const u32 = (...values: number[]) => new Uint8Array(values.flatMap((v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]))
const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0))
const zeros = (n: number) => new Uint8Array(n)

function join(parts: Uint8Array[]): Uint8Array {
	const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
	let at = 0
	for (const part of parts) { out.set(part, at); at += part.length }
	return out
}
const box = (type: string, ...parts: Uint8Array[]) => {
	const body = join(parts)
	return join([u32(body.length + 8), ascii(type), body])
}
/** Une boîte à version et drapeaux. */
const full = (type: string, flags: number, ...parts: Uint8Array[]) => box(type, u32(flags), ...parts)

const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000)
const TICKS = 512 // par image

// Numéros de la norme (H.273) pour ce que les navigateurs annoncent. Sans correspondance, le fichier n'en dit rien : une
// étiquette fausse décalerait les teintes.
const PRIMARIES: Record<string, number> = { bt709: 1, bt470bg: 5, smpte170m: 6 }
const TRANSFER: Record<string, number> = { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 }
const MATRICES: Record<string, number> = { bt709: 1, bt470bg: 5, smpte170m: 6 }
type Color = { primaries?: string | null; transfer?: string | null; matrix?: string | null; fullRange?: boolean | null }

function colorBox(color?: Color): Uint8Array {
	const codes = [PRIMARIES[color?.primaries ?? ''], TRANSFER[color?.transfer ?? ''], MATRICES[color?.matrix ?? '']]
	return codes.every(Boolean) ? box('colr', ascii('nclx'), u16(...codes), new Uint8Array([color?.fullRange ? 128 : 0])) : zeros(0)
}

/**
 * Les réglages du flux, pris dans la première image quand elle les porte, et non dans la description de l'encodeur : celle de
 * Firefox répète leur premier octet, ce qu'un lecteur strict refuse. Ils sortent alors des images, où ce format n'en veut pas.
 */
export function tidyAvc(samples: Mp4Sample[], description: Uint8Array): { samples: Mp4Sample[]; avcc: Uint8Array } {
	const split = (data: Uint8Array) => {
		const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
		const units: Uint8Array[] = []
		for (let at = 0; at + 4 < data.length;) {
			const size = view.getUint32(at)
			if (size === 0 || at + 4 + size > data.length) return null
			units.push(data.subarray(at + 4, at + 4 + size))
			at += 4 + size
		}
		return units
	}
	const kind = (unit: Uint8Array) => unit[0] & 31
	const first = samples.length ? split(samples[0].data) : null
	const sps = first?.find((u) => kind(u) === 7), pps = first?.find((u) => kind(u) === 8)
	if (!sps || !pps) return { samples, avcc: description }
	const avcc = join([new Uint8Array([1, sps[1], sps[2], sps[3], 0xff, 0xe1]), u16(sps.length), sps, new Uint8Array([1]), u16(pps.length), pps])
	const bare = samples.map((s) => {
		const units = s.key ? split(s.data) : null
		if (!units) return s
		return { key: s.key, data: join(units.filter((u) => kind(u) !== 7 && kind(u) !== 8).flatMap((u) => [u32(u.length), u])) }
	})
	return { samples: bare, avcc }
}

/** `avcc` : la description du flux que rend l'encodeur, réglé sur le format « avc ». */
export function muxMp4({ samples, avcc, color, width, height, fps }: { samples: Mp4Sample[]; avcc: Uint8Array; color?: Color; width: number; height: number; fps: number }): Uint8Array<ArrayBuffer> {
	const scale = fps * TICKS
	const duration = samples.length * TICKS
	// Un bloc par seconde, comme le font les encodeurs courants.
	const chunks: Mp4Sample[][] = []
	for (let i = 0; i < samples.length; i += fps) chunks.push(samples.slice(i, i + fps))
	const lastSize = chunks[chunks.length - 1]?.length ?? 0
	const runs = lastSize === fps || chunks.length === 1 ? [[1, lastSize, 1]] : [[1, fps, 1], [chunks.length, lastSize, 1]]
	const keys = samples.flatMap((s, i) => (s.key ? [i + 1] : []))

	const head = (mdatAt: number) => {
		let at = mdatAt
		const offsets = chunks.map((chunk) => { const start = at; at += chunk.reduce((n, s) => n + s.data.length, 0); return start })
		const entry = box('avc1', zeros(6), u16(1), zeros(16), u16(width, height), u32(0x480000, 0x480000, 0), u16(1), zeros(32), u16(24, 0xffff),
			box('avcC', avcc), colorBox(color))
		const table = box('stbl',
			full('stsd', 0, u32(1), entry),
			full('stts', 0, u32(1, samples.length, TICKS)),
			full('stss', 0, u32(keys.length, ...keys)),
			full('stsc', 0, u32(runs.length, ...runs.flat())),
			full('stsz', 0, u32(0, samples.length, ...samples.map((s) => s.data.length))),
			full('stco', 0, u32(offsets.length, ...offsets)))
		const media = box('mdia',
			full('mdhd', 0, u32(0, 0, scale, duration), u16(0x55c4, 0)),
			full('hdlr', 0, u32(0), ascii('vide'), zeros(12), ascii('Video\0')),
			box('minf', full('vmhd', 1, zeros(8)), box('dinf', full('dref', 0, u32(1), full('url ', 1))), table))
		return join([
			box('ftyp', ascii('isom'), u32(512), ascii('isomiso2avc1mp41')),
			box('moov',
				full('mvhd', 0, u32(0, 0, scale, duration, 0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(2)),
				box('trak', full('tkhd', 3, u32(0, 0, 1, 0, duration), zeros(16), MATRIX, u32(width * 65536, height * 65536)), media))
		])
	}
	// Les adresses dépendent de la taille de l'index, qui ne dépend pas d'elles.
	const size = head(0).length
	const data = samples.map((s) => s.data)
	const bytes = data.reduce((n, d) => n + d.length, 0)
	return join([head(size + 8), u32(bytes + 8), ascii('mdat'), ...data]) as Uint8Array<ArrayBuffer>
}
