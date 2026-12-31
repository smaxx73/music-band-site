import type { PendingQuery, Row } from 'postgres'
import sql from './db'
import { LOWEST, pendingImports, runScript, SCRIPT_BUSY } from './music'
import {
	activeGridRuns, analysisKey, cancelGridRun, gridRunFinished, requestGridRun, sourceVersion, type AudioTake
} from './recording-grids'
import { activeStems, dropStems, MAX_S, requestStems, stemsFinished } from './recording-stems'
import { usualTempo } from './song-takes'
import {
	addTallies, GROUP_STEMS_LIMIT, isMissing, tally, type AnalysisKind, type AnalysisStatus, type Batch, type Launch, type Level,
	type Priority, type Scope, type Statuses, type Tallies
} from '$lib/analyses'

// Analyses lancées par un admin, sur une prise, un morceau, un groupe ou plusieurs. Une prise à la fois,
// dans la file commune : après chacune, ce que demande un membre passe, puis le lancement le plus
// prioritaire. L'avancement est en base, un redémarrage le reprend où il en était.

/** Au-delà, ce n'est plus une prise illisible, c'est le calcul qui ne marche pas. */
const FAILURES_IN_A_ROW = 3
const RETRY_MS = 60_000
/** `setTimeout` ne sait pas attendre plus longtemps. */
const LONGEST_WAIT_MS = 2 ** 31 - 1
const KEPT_DAYS = 30
const NICE: Record<Priority, number> = { 0: LOWEST, 1: 10, 2: 0 }

// --- Où en est chaque prise ---

type TakeRow = AudioTake & {
	take: number
	song_title: string
	group_id: number
	group_name: string
	completeness: boolean
	chords: boolean
	/** Son de la grille gardée par un membre. */
	saved_version: string | null
	run: { id: number; state: string; version: string; key: string; params: { meter: string; bpm: number | null; stems?: boolean } } | null
	stems_state: string | null
	stems_version: string | null
}

async function takeRows(where: PendingQuery<Row[]>): Promise<TakeRow[]> {
	return sql<TakeRow[]>`
		SELECT r.id, r.song_id, r.file_path, r.file_hash, r.duration_s, r.trim_start_s, r.trim_end_s, r.enhanced_at, r.tempo_analysis,
			r.take, s.title AS song_title, s.group_id, g.name AS group_name, r.completeness_auto IS NOT NULL AS completeness,
			EXISTS (SELECT 1 FROM recording_chords c WHERE c.recording_id = r.id) AS chords, saved.source_version AS saved_version,
			(SELECT jsonb_build_object('id', n.id, 'state', n.state, 'version', n.source_version, 'key', n.analysis_key, 'params', n.params)
			 FROM recording_grid_runs n WHERE n.recording_id = r.id ORDER BY n.id DESC LIMIT 1) AS run,
			t.state AS stems_state, t.source_version AS stems_version
		FROM recordings r JOIN songs s ON s.id = r.song_id JOIN groups g ON g.id = s.group_id
		LEFT JOIN recording_grids saved ON saved.recording_id = r.id
		LEFT JOIN recording_stems t ON t.recording_id = r.id
		WHERE r.file_path IS DISTINCT FROM 'pending' AND ${where}
		ORDER BY r.id DESC
	`
}

function gridStatus(take: TakeRow, version: string, active: number[]): AnalysisStatus {
	const { run } = take
	if (run && active.includes(run.id)) return 'busy'
	// Corrigée par un membre, elle est faite, quel que soit le calcul d'où elle est partie.
	if (take.saved_version === version) return 'done'
	if (!run) return 'todo'
	if (run.state !== 'done') return 'failed'
	return run.key === analysisKey(version, run.params) && run.version === version ? 'done' : 'old'
}

function statusesOf(take: TakeRow, active: { grids: number[]; stems: number[] }): Statuses {
	const made = (done: boolean): AnalysisStatus => (done ? 'done' : 'todo')
	// La complétude se juge aussi sur une vidéo seule, par sa durée.
	const completeness = made(take.completeness)
	if (!take.file_path) return { chords: 'none', tempo: 'none', completeness, grid: 'none', stems: 'none' }
	const version = sourceVersion(take)
	const tooLong = (take.duration_s ?? 0) > MAX_S
	const separated = take.stems_version === version ? take.stems_state : null
	return {
		chords: made(take.chords), tempo: made(!!take.tempo_analysis), completeness,
		grid: tooLong ? 'none' : gridStatus(take, version, active.grids),
		stems: tooLong ? 'none' : active.stems.includes(take.id) ? 'busy' : separated === 'done' ? 'done' : separated ? 'failed' : 'todo'
	}
}
const activeNow = () => ({ grids: activeGridRuns(), stems: activeStems() })

/** Les prises d'une sélection qui restent à faire, les plus récentes d'abord. */
async function takesToDo(kind: AnalysisKind, { level, ids, limit }: Scope, redo: boolean): Promise<number[]> {
	const column = { groups: sql`s.group_id`, songs: sql`r.song_id`, takes: sql`r.id` }[level]
	const active = activeNow()
	return (await takeRows(sql`${column} = ANY(${ids})`))
		.filter((take) => {
			const status = statusesOf(take, active)[kind]
			return redo ? status !== 'none' : isMissing(status)
		})
		.slice(0, limit)
		.map((take) => take.id)
}

const takeName = (take: Pick<TakeRow, 'song_title' | 'take'>) => `${take.song_title}, prise ${take.take}`

async function scopeLabel({ level, ids }: Scope): Promise<string | null> {
	if (level === 'groups') {
		const names = (await sql<{ id: number; name: string }[]>`SELECT id, name FROM groups ORDER BY name`)
		const chosen = names.filter((group) => ids.includes(group.id))
		if (!chosen.length) return null
		return chosen.length === names.length && names.length > 1 ? 'Tous les groupes' : chosen.map((group) => group.name).join(', ')
	}
	if (level === 'songs') {
		const songs = await sql<{ title: string; name: string }[]>`
			SELECT s.title, g.name FROM songs s JOIN groups g ON g.id = s.group_id WHERE s.id = ANY(${ids})`
		return songs.length ? `${songs.length === 1 ? songs[0].title : `${songs.length} morceaux`} · ${songs[0].name}` : null
	}
	const takes = await sql<{ take: number; song_title: string; name: string }[]>`
		SELECT r.take, s.title AS song_title, g.name FROM recordings r JOIN songs s ON s.id = r.song_id JOIN groups g ON g.id = s.group_id
		WHERE r.id = ANY(${ids})`
	return takes.length ? `${takes.length === 1 ? takeName(takes[0]) : `${takes[0].song_title}, ${takes.length} prises`} · ${takes[0].name}` : null
}

// --- La page ---

export type AnalysisRow = { id: number; name: string; takes: number; tallies: Tallies; statuses: Statuses | null }

/** Tous les groupes, les morceaux d'un groupe, ou les prises d'un morceau. `null` : il n'existe pas. */
export async function analysisRows(groupId: number | null, songId: number | null): Promise<{
	level: Level; group: { id: number; name: string } | null; song: { id: number; title: string } | null; rows: AnalysisRow[]
} | null> {
	const [group] = groupId === null ? [] : await sql<{ id: number; name: string }[]>`SELECT id, name FROM groups WHERE id = ${groupId}`
	const [song] = songId === null ? [] : await sql<{ id: number; title: string }[]>`SELECT id, title FROM songs WHERE id = ${songId} AND group_id = ${groupId}`
	if ((groupId !== null && !group) || (songId !== null && !song)) return null
	const takes = await takeRows(song ? sql`r.song_id = ${song.id}` : group ? sql`s.group_id = ${group.id}` : sql`true`)
	const active = activeNow()
	if (song) {
		return {
			level: 'takes', group, song,
			rows: takes.map((take) => {
				const statuses = statusesOf(take, active)
				return { id: take.id, name: `Prise ${take.take}`, takes: 1, tallies: tally([statuses]), statuses }
			})
		}
	}
	const parts = new Map<number, { name: string; statuses: Statuses[] }>()
	for (const take of takes) {
		const [id, name] = group ? [take.song_id, take.song_title] : [take.group_id, take.group_name]
		if (!parts.has(id)) parts.set(id, { name, statuses: [] })
		parts.get(id)!.statuses.push(statusesOf(take, active))
	}
	return {
		level: group ? 'songs' : 'groups', group: group ?? null, song: null,
		rows: [...parts].map(([id, { name, statuses }]) => ({ id, name, takes: statuses.length, tallies: tally(statuses), statuses: null }))
			.sort((a, b) => a.name.localeCompare(b.name, 'fr'))
	}
}

/** Les lancements, tous ou ceux d'un groupe : ceux qui tournent ou attendent, dans l'ordre où ils passeront, puis les derniers finis. */
export async function analysisBatches(userId: number | null = null, groupId: number | null = null): Promise<Batch[]> {
	const rows = await sql<Batch[]>`
		SELECT * FROM (
			SELECT b.id, b.kind, b.label, b.redo, b.priority, b.state, b.run_at, b.total, b.total - cardinality(b.pending) AS done, b.failed,
				b.spent_s, b.error, b.finished_at, u.display_name AS requested_by, b.requested_by_user_id IS NOT DISTINCT FROM ${userId}::int AS mine,
				row_number() OVER (PARTITION BY b.state = 'done' ORDER BY b.finished_at DESC) AS rank
			FROM analysis_batches b LEFT JOIN users u ON u.id = b.requested_by_user_id
			WHERE ${groupId === null ? sql`true` : sql`b.group_id = ${groupId}`}
		) b WHERE b.state != 'done' OR b.rank <= 5
		ORDER BY array_position(ARRAY['running', 'paused', 'scheduled', 'done'], b.state), b.finished_at DESC, b.run_at, b.priority DESC, b.id
	`
	const now = new Map([...current.values()].map((unit) => [unit.batch, unit.name]))
	return rows.map((row) => ({ ...row, current: now.get(row.id) ?? null }))
		// Dans leur file, ceux qui calculent d'abord, puis par priorité.
		.sort((a, b) => (a.state === 'running' && b.state === 'running' ? Number(!!b.current) - Number(!!a.current) || b.priority - a.priority : 0))
}

export type AskedAnalysis = { kind: AnalysisKind; name: string; requested_by: string | null; running: boolean }

/** Ce que des membres ont demandé et qui n'est pas fini. Les découpes en nombre : un import ne regarde que son
 * déposant ; aucune pour l'admin d'un groupe. */
export async function askedByMembers(groupId: number | null = null): Promise<{ takes: AskedAnalysis[]; imports: number }> {
	const ours = (kind: AnalysisKind) => [...current.values()].filter((unit) => unit.kind === kind && unit.owned).flatMap((unit) => unit.ids)
	const active = activeNow()
	const takes = await sql<AskedAnalysis[]>`
		SELECT a.kind, s.title || ', prise ' || r.take || ' · ' || g.name AS name, u.display_name AS requested_by, a.state = 'running' AS running
		FROM (
			SELECT 'grid' AS kind, recording_id, requested_by_user_id, state, created_at FROM recording_grid_runs
			WHERE id = ANY(${active.grids}) AND recording_id != ALL(${ours('grid')})
			UNION ALL
			SELECT 'stems', recording_id, requested_by_user_id, state, created_at FROM recording_stems
			WHERE recording_id = ANY(${active.stems}) AND recording_id != ALL(${ours('stems')})
		) a JOIN recordings r ON r.id = a.recording_id JOIN songs s ON s.id = r.song_id JOIN groups g ON g.id = s.group_id
		LEFT JOIN users u ON u.id = a.requested_by_user_id
		WHERE ${groupId === null ? sql`true` : sql`g.id = ${groupId}`}
		ORDER BY a.state = 'running' DESC, a.created_at
	`
	return { takes, imports: groupId === null ? pendingImports() : 0 }
}

/** Secondes par prise, d'après les derniers lancements de chaque analyse. */
export async function analysisPace(): Promise<Partial<Record<AnalysisKind, number>>> {
	const rows = await sql<{ kind: AnalysisKind; pace: number }[]>`
		SELECT kind, sum(spent_s) / sum(total - cardinality(pending)) AS pace FROM analysis_batches
		GROUP BY kind HAVING sum(total - cardinality(pending)) >= 5 AND sum(spent_s) > 0`
	return Object.fromEntries(rows.map((row) => [row.kind, row.pace]))
}

// --- Lancer, arrêter ---

/** Un lancement par analyse choisie. Rend leur nombre : zéro, s'il n'y avait rien à faire. */
export async function launchAnalyses({ kinds, scope, redo, priority, runAt }: Launch, userId: number): Promise<number> {
	const label = await scopeLabel(scope)
	const groupId = await onlyGroup(scope)
	if (!label) return 0
	await sql`DELETE FROM analysis_batches WHERE state = 'done' AND finished_at < now() - make_interval(days => ${KEPT_DAYS})`
	let launched = 0
	for (const kind of kinds) {
		const takes = await takesToDo(kind, scope, redo)
		// Programmé, il se relit à l'heure dite : des prises peuvent arriver d'ici là.
		if (!takes.length && !runAt) continue
		await sql`
			INSERT INTO analysis_batches (kind, group_id, label, scope, redo, priority, state, run_at, pending, total, requested_by_user_id)
			VALUES (${kind}, ${groupId}, ${label}, ${sql.json(scope)}, ${redo}, ${priority}, ${runAt ? 'scheduled' : 'running'}, ${runAt}, ${takes}, ${takes.length}, ${userId})
		`
		launched++
	}
	wake()
	return launched
}

/** Le groupe de toute la sélection, `null` si elle en touche plusieurs. */
async function onlyGroup({ level, ids }: Scope): Promise<number | null> {
	const groups = level === 'groups' ? ids : (await sql<{ group_id: number }[]>`
		SELECT DISTINCT s.group_id FROM songs s ${level === 'songs' ? sql`WHERE s.id = ANY(${ids})`
			: sql`JOIN recordings r ON r.song_id = s.id WHERE r.id = ANY(${ids})`}`).map((row) => row.group_id)
	return groups.length === 1 ? groups[0] : null
}

/** Lancement demandé par l'admin d'un groupe (`parseGroupLaunch`) : sur ses prises seulement. */
export async function launchForGroup(launch: Launch, groupId: number, userId: number): Promise<{ launched: number } | { status: number; error: string }> {
	const { scope } = launch
	// Avant tout le reste : le titre d'un morceau d'un autre groupe ne doit pas revenir dans un libellé.
	const [{ found }] = await sql<{ found: number }[]>`
		SELECT count(*)::int AS found FROM ${scope.level === 'songs' ? sql`songs s WHERE s.id = ANY(${scope.ids})`
			: sql`recordings r JOIN songs s ON s.id = r.song_id WHERE r.id = ANY(${scope.ids})`} AND s.group_id = ${groupId}`
	if (found !== scope.ids.length) return { status: 404, error: 'Un morceau ou une prise n’existe plus. Recharge la page.' }
	if (launch.kinds.includes('stems')) {
		// Sans quoi une seconde demande reprendrait les mêmes prises, et la limite ne limiterait rien.
		const [busy] = await sql`SELECT 1 FROM analysis_batches WHERE kind = 'stems' AND group_id = ${groupId} AND state != 'done' LIMIT 1`
		if (busy) return { status: 409, error: 'Des pistes sont déjà en route ou prévues pour le groupe. Décoche-les, ou attends la fin.' }
	}
	let launched = 0
	for (const kind of launch.kinds) {
		launched += await launchAnalyses({ ...launch, kinds: [kind], scope: kind === 'stems' ? { ...scope, limit: GROUP_STEMS_LIMIT } : scope }, userId)
	}
	return { launched }
}

/** Arrêt par l'admin d'un groupe : son propre lancement, dans ce groupe. */
export async function dropGroupBatch(id: number, groupId: number, userId: number): Promise<boolean> {
	const [own] = await sql`SELECT 1 FROM analysis_batches WHERE id = ${id} AND group_id = ${groupId} AND requested_by_user_id = ${userId} AND state != 'done'`
	if (own) await dropBatch(id)
	return !!own
}

/** Le calcul en cours est lâché : sa prise se refera à la reprise. */
export async function pauseBatch(id: number): Promise<void> {
	await sql`UPDATE analysis_batches SET state = 'paused', error = NULL WHERE id = ${id} AND state = 'running'`
	release(id)
}
export async function resumeBatch(id: number): Promise<void> {
	await sql`UPDATE analysis_batches SET state = 'running', error = NULL WHERE id = ${id} AND state = 'paused'`
	wake()
}
/** Ce qui a été calculé reste. */
export async function dropBatch(id: number): Promise<void> {
	await sql`DELETE FROM analysis_batches WHERE id = ${id} AND state != 'done'`
	release(id)
	wake()
}
export async function runBatchNow(id: number): Promise<void> {
	await sql`UPDATE analysis_batches SET run_at = now() WHERE id = ${id} AND state = 'scheduled'`
	wake()
}
export async function setBatchPriority(id: number, priority: Priority): Promise<void> {
	await sql`UPDATE analysis_batches SET priority = ${priority} WHERE id = ${id} AND state != 'done'`
}

/** Au démarrage du serveur : ce qu'un déploiement a interrompu, et ce qui devait partir pendant ce temps. */
export function resumeAnalyses(): void {
	process.once('sveltekit:shutdown', () => {
		stopping = true
		for (const unit of current.values()) unit.control.abort()
	})
	wake()
}

// --- Les calculs ---

// Séparer une prise prend des minutes et a déjà sa propre file : deux fils, qui avancent ensemble.
const LANES = { quick: ['chords', 'tempo', 'completeness', 'grid'], stems: ['stems'] } satisfies Record<string, AnalysisKind[]>
type Lane = keyof typeof LANES
type Unit = {
	batch: number; kind: AnalysisKind; ids: number[]; name: string; control: AbortController
	/** Faux tant qu'on attend un calcul qu'un membre avait déjà demandé : il est à lui, on ne l'arrête pas. */
	owned: boolean
}
type Pending = { id: number; kind: AnalysisKind; redo: boolean; priority: Priority; pending: number[]; requested_by_user_id: number | null }
type Outcome = 'done' | 'empty' | 'failed' | 'busy'

const current = new Map<Lane, Unit>()
const looping = new Set<Lane>()
const wanted = new Set<Lane>()
const failures = new Map<number, number>()
let stopping = false
let alarm: { timer: ReturnType<typeof setTimeout>; at: number } | null = null

function wake() {
	for (const lane of Object.keys(LANES) as Lane[]) {
		wanted.add(lane)
		void loop(lane)
	}
}
function release(batch: number) {
	for (const unit of current.values()) if (unit.batch === batch) unit.control.abort()
}
/** Un seul réveil, le plus proche ; en se levant, il remet le suivant. */
function wakeIn(ms: number) {
	const wait = Math.min(Math.max(ms, 1000), LONGEST_WAIT_MS)
	const at = Date.now() + wait
	if (alarm && alarm.at <= at) return
	if (alarm) clearTimeout(alarm.timer)
	alarm = { at, timer: setTimeout(() => { alarm = null; wake() }, wait) }
	alarm.timer.unref()
}

async function loop(lane: Lane) {
	if (looping.has(lane)) return
	looping.add(lane)
	try {
		// Un lancement ajouté pendant la dernière lecture vide ne s'oublie pas.
		while (wanted.delete(lane)) while (!stopping && await step(lane));
		const [next] = await sql<{ wait: number }[]>`
			SELECT extract(epoch FROM min(run_at) - now())::float * 1000 AS wait FROM analysis_batches WHERE state = 'scheduled' HAVING count(*) > 0`
		if (next) wakeIn(next.wait)
	} catch (error) {
		console.error('[analyses]', lane, error)
		wakeIn(RETRY_MS)
	} finally {
		looping.delete(lane)
		if (wanted.has(lane) && !stopping) void loop(lane)
	}
}

/** L'heure est venue : la sélection se relit, avec les prises arrivées depuis. */
async function startDue() {
	const due = await sql<{ id: number; kind: AnalysisKind; scope: Scope; redo: boolean }[]>`
		SELECT id, kind, scope, redo FROM analysis_batches WHERE state = 'scheduled' AND run_at <= now()`
	for (const { id, kind, scope, redo } of due) {
		const takes = await takesToDo(kind, scope, redo)
		await sql`UPDATE analysis_batches SET state = 'running', pending = ${takes}, total = ${takes.length} WHERE id = ${id} AND state = 'scheduled'`
	}
}

/** Une prise du lancement le plus prioritaire. `false` : plus rien à faire. */
async function step(lane: Lane): Promise<boolean> {
	await startDue()
	const [batch] = await sql<Pending[]>`
		SELECT id, kind, redo, priority, pending, requested_by_user_id FROM analysis_batches
		WHERE state = 'running' AND kind = ANY(${LANES[lane]}) ORDER BY priority DESC, id LIMIT 1`
	if (!batch) return false

	const active = activeNow()
	const rows = new Map((await takeRows(sql`r.id = ANY(${batch.pending})`)).map((take) => [take.id, take]))
	// Supprimée, ou faite entre-temps par un membre : rien à calculer.
	const left = batch.pending.filter((id) => {
		const take = rows.get(id)
		return take && (batch.redo || isMissing(statusesOf(take, active)[batch.kind]))
	})
	if (!left.length) {
		await sql`UPDATE analysis_batches SET state = 'done', pending = '{}', finished_at = now() WHERE id = ${batch.id} AND state = 'running'`
		failures.delete(batch.id)
		return true
	}
	const first = rows.get(left[0])!
	// Le tempo et la complétude se jugent d'après les autres prises du morceau : toutes ensemble.
	const whole = batch.kind === 'tempo' || batch.kind === 'completeness'
	const ids = whole ? left.filter((id) => rows.get(id)!.song_id === first.song_id) : [first.id]
	const unit: Unit = {
		batch: batch.id, kind: batch.kind, ids, owned: true, control: new AbortController(),
		name: ids.length > 1 ? `${first.song_title}, ${ids.length} prises` : takeName(first)
	}
	current.set(lane, unit)
	const start = performance.now()
	let outcome: Outcome
	let seconds: number
	try {
		({ outcome, seconds } = await compute(unit, first, batch))
	} catch (error) {
		console.error('[analyses]', batch.kind, unit.name, error)
		outcome = 'failed'
		seconds = (performance.now() - start) / 1000
	} finally {
		current.delete(lane)
	}
	if (unit.control.signal.aborted) return !stopping
	if (outcome === 'busy') {
		// Un script lancé à la main tient la place.
		wakeIn(RETRY_MS)
		return false
	}
	const remaining = left.filter((id) => !ids.includes(id))
	await sql`
		UPDATE analysis_batches SET pending = ${remaining}, spent_s = spent_s + ${seconds},
			failed = failed + ${outcome === 'done' ? 0 : ids.length}
		WHERE id = ${batch.id} AND state != 'done'`
	const inARow = outcome === 'failed' ? (failures.get(batch.id) ?? 0) + 1 : 0
	failures.set(batch.id, inARow)
	if (inARow >= FAILURES_IN_A_ROW) {
		failures.delete(batch.id)
		await sql`
			UPDATE analysis_batches SET state = 'paused', error = ${`${inARow} échecs de suite : le détail est dans les journaux du serveur.`}
			WHERE id = ${batch.id} AND state = 'running' AND cardinality(pending) > 0`
	}
	return true
}

const SCRIPTS = { chords: 'chords.mjs', tempo: 'tempo.mjs', completeness: 'classify.mjs' }

async function compute(unit: Unit, take: TakeRow, { redo, priority, requested_by_user_id: userId }: Pending): Promise<{ outcome: Outcome; seconds: number }> {
	const { signal } = unit.control
	const nice = NICE[priority]
	const start = performance.now()
	const after = (outcome: Outcome) => ({ outcome, seconds: (performance.now() - start) / 1000 })

	if (unit.kind === 'grid') {
		const { tempo_analysis: tempo } = take
		const raw = tempo && tempo.kind !== 'unknown' ? {} : { bpm: await usualTempo(take.song_id) }
		const asked = await requestGridRun(take, userId, raw, { nice, redo })
		if (!asked.ok) return after('failed')
		const { run, created } = asked.value
		unit.owned = created
		const stop = () => { if (created) void cancelGridRun(take.id, run.id) }
		signal.addEventListener('abort', stop)
		if (signal.aborted) stop()
		const outcome = await gridRunFinished(run.id)
		return after(outcome === 'stopped' ? 'empty' : outcome)
	}
	if (unit.kind === 'stems') {
		if (redo && !activeStems().includes(take.id)) await dropStems(take.id)
		const { state, created } = await requestStems(take, userId, nice)
		unit.owned = created
		// À l'arrêt du serveur, la ligne reste : l'écran de la prise dit alors qu'elle a été interrompue.
		const stop = () => { if (created && !stopping) void dropStems(take.id) }
		signal.addEventListener('abort', stop)
		if (signal.aborted) stop()
		if (!created && state.state === 'failed') return after('failed')
		await stemsFinished(take.id)
		const [row] = await sql<{ state: string }[]>`SELECT state FROM recording_stems WHERE recording_id = ${take.id}`
		return after(!row ? 'empty' : row.state === 'done' ? 'done' : 'failed')
	}
	const { code, seconds } = await runScript(SCRIPTS[unit.kind], unit.ids.map(String), signal, nice)
	return { outcome: code === 0 ? 'done' : code === SCRIPT_BUSY ? 'busy' : 'failed', seconds }
}

/** Pour la carte de « Gestion » : les prises analysées du groupe. */
export async function groupAnalysesSummary(groupId: number) {
	const table = await analysisRows(groupId, null)
	return addTallies(table?.rows.map((row) => row.tallies) ?? [], 'grid')
}

/** Pour l'accueil de l'administration. */
export async function analysesSummary() {
	const [groups, batches, asked] = await Promise.all([analysisRows(null, null), analysisBatches(), askedByMembers()])
	return {
		tallies: groups!.rows.map((row) => row.tallies),
		running: batches.filter((batch) => batch.state === 'running'),
		paused: batches.filter((batch) => batch.state === 'paused').length,
		scheduled: batches.filter((batch) => batch.state === 'scheduled').length,
		asked: asked.takes.length + asked.imports
	}
}
