import type { SupabaseClient } from '@supabase/supabase-js'
import { listSavedSongs, mergeSavedSongs, type SavedSong } from '../song/savedSongs'
import { audioIdsIn, migrateProject, type StudioProject } from '../studio/project'
import { keepIncoming, listSnapshots, loadAudio, saveAudio, storedAudioIds } from '../studio/storage'
import { packAudio, unpackAudio } from './audioFile'

/**
 * Keeps your work in your account: saved Create songs and Studio songs (with their recordings).
 * This browser stays the working copy; the account is the copy that follows you to other devices.
 * Where both have a song, the one changed last wins. Recordings never change once made, so each
 * goes up once.
 */
export interface Row { kind: 'song' | 'studio'; id: string; name: string; data: unknown; updated_at: string }

export interface SyncResult { sent: number; received: number; audioSent: number; audioReceived: number }

const BUCKET = 'audio'
const seenKey = (userId: string) => `riffmancer.cloud.${userId}`

interface Seen {
  /** What each item looked like (updatedAt) when it last went up or came down. */
  items: Record<string, number>
  audio: string[]
  /** Deleted here, not yet deleted in the account (offline, or the request failed). */
  deleted?: string[]
  /** Studio songs brought here with recordings that didn't come down yet. */
  missing?: string[]
}

function readSeen(userId: string): Seen {
  try {
    const raw = localStorage.getItem(seenKey(userId))
    const parsed = raw ? (JSON.parse(raw) as Seen) : undefined
    return { items: parsed?.items ?? {}, audio: parsed?.audio ?? [], deleted: parsed?.deleted ?? [], missing: parsed?.missing ?? [] }
  } catch {
    return { items: {}, audio: [], deleted: [], missing: [] }
  }
}
function writeSeen(userId: string, seen: Seen) {
  try { localStorage.setItem(seenKey(userId), JSON.stringify(seen)) } catch { /* full: it only costs a re-check next time */ }
}

const stamp = (row: Pick<Row, 'updated_at'>) => Date.parse(row.updated_at) || 0
const itemKey = (kind: Row['kind'], id: string) => `${kind}:${id}`

/** Which way each item should go, given both sides. Pure, so it can be tested. */
export function plan(local: { kind: Row['kind']; id: string; at: number }[], remote: { kind: Row['kind']; id: string; at: number }[], seen: Seen['items']) {
  const remoteByKey = new Map(remote.map((item) => [itemKey(item.kind, item.id), item]))
  const localByKey = new Map(local.map((item) => [itemKey(item.kind, item.id), item]))
  const up = local.filter((item) => {
    const there = remoteByKey.get(itemKey(item.kind, item.id))
    // Gone from the account after it was there: deleted on another device, so it isn't sent back.
    return !there ? !(itemKey(item.kind, item.id) in seen) : item.at > there.at
  })
  const down = remote.filter((item) => {
    const here = localByKey.get(itemKey(item.kind, item.id))
    return !here || item.at > here.at
  })
  return { up, down }
}

async function uploadAudio(db: SupabaseClient, userId: string, ids: Iterable<string>, seen: Seen): Promise<number> {
  const done = new Set(seen.audio)
  let sent = 0
  for (const id of ids) {
    if (done.has(id)) continue
    const audio = await loadAudio(id)
    if (!audio) continue
    const file = packAudio(audio)
    const { error } = await db.storage.from(BUCKET).upload(`${userId}/${id}`, file.blob, { upsert: false, contentType: file.blob.type || 'application/octet-stream', metadata: file.name ? { name: file.name } : undefined })
    // Already there (from another device) counts as done.
    if (error && !/exists|duplicate|409/i.test(`${error.message} ${(error as { statusCode?: string }).statusCode ?? ''}`)) throw new Error(`Couldn't upload a recording: ${error.message}`)
    done.add(id)
    if (!error) sent++
  }
  seen.audio = [...done]
  return sent
}

/** Brings a song's recordings here. `missing` counts the ones that didn't come, to try again next time. */
async function downloadAudio(db: SupabaseClient, userId: string, project: StudioProject, seen: Seen): Promise<{ received: number; missing: number }> {
  let received = 0, missing = 0
  const here = await storedAudioIds()
  for (const id of audioIdsIn(project)) {
    if (here.has(id)) continue
    const { data, error } = await db.storage.from(BUCKET).download(`${userId}/${id}`)
    if (error || !data) { missing++; continue }
    const info = await db.storage.from(BUCKET).info(`${userId}/${id}`).catch(() => undefined)
    const name = (info?.data?.metadata as { name?: string } | undefined)?.name
    await saveAudio(id, await unpackAudio(data, name))
    received++
  }
  if (received) seen.audio = [...new Set([...seen.audio, ...audioIdsIn(project)])]
  const waiting = new Set(seen.missing)
  if (missing) waiting.add(project.id); else waiting.delete(project.id)
  seen.missing = [...waiting]
  return { received, missing }
}

async function deleteRow(db: SupabaseClient, kind: Row['kind'], id: string): Promise<boolean> {
  const { error } = await db.from('saved_items').delete().match({ kind, id })
  return !error
}

/** Two-way sync of everything kept in this browser with the signed-in account. */
export async function syncAccount(db: SupabaseClient, userId: string): Promise<SyncResult> {
  const seen = readSeen(userId)
  // Deletes that didn't reach the account yet go first, so a deleted song isn't brought back.
  for (const key of [...(seen.deleted ?? [])]) {
    const [kind, ...rest] = key.split(':')
    if (await deleteRow(db, kind as Row['kind'], rest.join(':'))) seen.deleted = seen.deleted?.filter((other) => other !== key)
  }
  const pendingDeletes = new Set(seen.deleted)
  const songs = listSavedSongs()
  const studios = await listSnapshots()
  const { data, error } = await db.from('saved_items').select('kind,id,name,updated_at')
  if (error) { writeSeen(userId, seen); throw new Error(`Couldn't reach your account: ${error.message}`) }
  const remote = ((data ?? []) as Pick<Row, 'kind' | 'id' | 'name' | 'updated_at'>[]).filter((row) => !pendingDeletes.has(itemKey(row.kind, row.id)))
  const local = [
    ...songs.map((song) => ({ kind: 'song' as const, id: song.id, at: song.savedAt })),
    ...studios.map((project) => ({ kind: 'studio' as const, id: project.id, at: project.updatedAt })),
  ]
  const { up, down } = plan(local, remote.map((row) => ({ kind: row.kind, id: row.id, at: stamp(row) })), seen.items)
  const result: SyncResult = { sent: 0, received: 0, audioSent: 0, audioReceived: 0 }

  for (const item of up) {
    const song = item.kind === 'song' ? songs.find((candidate) => candidate.id === item.id) : undefined
    const project = item.kind === 'studio' ? studios.find((candidate) => candidate.id === item.id) : undefined
    if (project) result.audioSent += await uploadAudio(db, userId, audioIdsIn(project), seen)
    const row = { kind: item.kind, id: item.id, name: song?.song.title ?? project?.name ?? '', data: song ?? project, updated_at: new Date(item.at).toISOString() }
    const { error: upsertError } = await db.from('saved_items').upsert(row, { onConflict: 'user_id,kind,id' })
    if (upsertError) throw new Error(`Couldn't save "${row.name}" to your account: ${upsertError.message}`)
    seen.items[itemKey(item.kind, item.id)] = item.at
    result.sent++
  }

  if (down.length) {
    const { data: rows, error: rowsError } = await db.from('saved_items').select('kind,id,name,data,updated_at').in('id', down.map((item) => item.id))
    if (rowsError) throw new Error(`Couldn't load your songs: ${rowsError.message}`)
    const wanted = new Set(down.map((item) => itemKey(item.kind, item.id)))
    const incomingSongs: SavedSong[] = []
    for (const row of (rows ?? []) as Row[]) {
      if (!wanted.has(itemKey(row.kind, row.id))) continue
      if (row.kind === 'song') incomingSongs.push(row.data as SavedSong)
      else {
        const project = migrateProject(row.data)
        if (!project) continue
        result.audioReceived += (await downloadAudio(db, userId, project, seen)).received
        await keepIncoming(project)
      }
      seen.items[itemKey(row.kind, row.id)] = stamp(row)
      result.received++
    }
    if (incomingSongs.length) mergeSavedSongs(incomingSongs)
  }
  // Recordings that didn't come down last time.
  for (const id of [...(seen.missing ?? [])]) {
    const project = (await listSnapshots()).find((candidate) => candidate.id === id)
    if (project) result.audioReceived += (await downloadAudio(db, userId, project, seen)).received
    else seen.missing = seen.missing?.filter((other) => other !== id)
  }
  writeSeen(userId, seen)
  return result
}

/**
 * Deletes a song from the account (its recordings stay; other songs may use them). Until the account
 * confirms it, the delete is kept and tried again on every sync.
 */
export async function forgetInAccount(db: SupabaseClient | undefined, userId: string, kind: Row['kind'], id: string): Promise<void> {
  const key = itemKey(kind, id)
  const seen = readSeen(userId)
  delete seen.items[key]
  seen.deleted = [...new Set([...(seen.deleted ?? []), key])]
  writeSeen(userId, seen)
  if (!db || !(await deleteRow(db, kind, id).catch(() => false))) return
  const after = readSeen(userId)
  after.deleted = after.deleted?.filter((other) => other !== key)
  writeSeen(userId, after)
}
