import test from 'node:test'
import assert from 'node:assert/strict'
import { pageDepth, pageMotion, sharedVisual } from '../src/lib/page-motion.ts'

// La route tient ici lieu de chemin sans ses identifiants.
const at = (path) => ({ path, route: path.replace(/\d+/g, '[id]') })
const motion = (from, to, delta) => pageMotion(at(from), at(to), delta)

test('la profondeur range les pages', () => {
	assert.equal(pageDepth('/'), 0)
	assert.equal(pageDepth('/sessions'), 0)
	assert.equal(pageDepth('/upload'), 1)
	assert.equal(pageDepth('/sessions/4'), 1)
	assert.equal(pageDepth('/recording/12'), 2)
	assert.equal(pageDepth('/songs/7/partition'), 2)
})

test('entre deux sections, un fondu, retour du navigateur compris', () => {
	assert.equal(motion('/', '/sessions'), 'fade')
	assert.equal(motion('/songs', '/plus', -1), 'fade')
})

test('entrer dans un objet avance, en sortir revient', () => {
	assert.equal(motion('/songs', '/songs/7'), 'forward')
	assert.equal(motion('/sessions/4', '/recording/12'), 'forward')
	assert.equal(motion('/songs/7', '/songs/7/partition'), 'forward')
	assert.equal(motion('/recording/12', '/sessions/4'), 'back')
	assert.equal(motion('/playlists/3', '/playlists'), 'back')
})

test("l'historique décide du sens, même vers une page plus profonde", () => {
	assert.equal(motion('/songs/7', '/recording/12', -1), 'back')
	assert.equal(motion('/recording/12', '/songs/7', 1), 'forward')
})

test('la même page, un autre contenu : un fondu', () => {
	assert.equal(motion('/recording/12', '/recording/13'), 'fade')
	assert.equal(motion('/recording/13', '/recording/12', -1), 'fade')
})

test('entre deux objets de même profondeur, on avance', () => {
	assert.equal(motion('/sessions/4', '/songs/7'), 'forward')
})

test("le visuel partagé est celui de l'objet ouvert, sinon de celui qu'on quitte", () => {
	assert.equal(sharedVisual('/playlists', '/playlists/3'), 'playlist-3')
	assert.equal(sharedVisual('/perso/8', '/perso'), 'perso-8')
	assert.equal(sharedVisual('/setlists/5', '/songs/7'), 'song-7')
	assert.equal(sharedVisual('/sessions/4', '/recording/12'), null)
	assert.equal(sharedVisual('/songs/7', '/songs/7/partition'), 'song-7')
})
