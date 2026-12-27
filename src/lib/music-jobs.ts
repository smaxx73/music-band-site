import { getContext, setContext } from 'svelte'

/** Une analyse de découpe lancée par le membre, qui continue même s'il a quitté sa page. */
export type MusicJobInfo = {
	/** L'import analysé : `/decoupe/[id]`. */
	id: string
	file_name: string
	state: 'queued' | 'running' | 'ready' | 'failed'
}

export const isPending = (job: MusicJobInfo) => job.state === 'queued' || job.state === 'running'

// Sondé par le layout seul, relu par la liste des fichiers à découper.
const KEY = Symbol('music-jobs')
export const shareMusicJobs = (read: () => MusicJobInfo[]) => setContext(KEY, read)
export const sharedMusicJobs = () => getContext<(() => MusicJobInfo[]) | undefined>(KEY) ?? (() => [])
