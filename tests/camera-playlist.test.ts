import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PLAYLIST_MAX,
  addPlaylistIds,
  movePlaylistId,
  normalizePlaylistIds,
  parsePlaylistParam,
  playlistSnapshotUrl,
  resolvePlaylistCameras,
  serializePlaylistParam,
  togglePlaylistId,
} from '../lib/camera-playlist';
import type { Camera } from '../types/camera';

function camera(id: string): Camera {
  return { id, name: id, type: 'provincial', lat: 24.6, lng: 121.7, streamUrl: `https://cctv-ss02.thb.gov.tw/${id}` };
}

test('normalizes playlist ids: dedupe, trim, drop unsafe values, cap length', () => {
  assert.deepEqual(normalizePlaylistIds([' a ', 'a', 'b', '', 3, null, 'x<script>', 'c,d']), ['a', 'b']);
  const many = Array.from({ length: PLAYLIST_MAX + 10 }, (_, index) => `cam-${index}`);
  assert.equal(normalizePlaylistIds(many).length, PLAYLIST_MAX);
  assert.deepEqual(normalizePlaylistIds('not-array'), []);
});

test('parses and serializes the list= URL parameter', () => {
  assert.deepEqual(parsePlaylistParam('provincial-CCTV-41-0090-091-003,freeway-1,,freeway-1'), ['provincial-CCTV-41-0090-091-003', 'freeway-1']);
  assert.equal(serializePlaylistParam(['a', 'b', 'a']), 'a,b');
  assert.equal(serializePlaylistParam([]), null);
  assert.deepEqual(parsePlaylistParam(null), []);
});

test('toggle adds in tap order and removes on second tap', () => {
  let ids: string[] = [];
  ids = togglePlaylistId(ids, 'c');
  ids = togglePlaylistId(ids, 'a');
  ids = togglePlaylistId(ids, 'b');
  assert.deepEqual(ids, ['c', 'a', 'b']);
  assert.deepEqual(togglePlaylistId(ids, 'a'), ['c', 'b']);
});

test('toggle does not grow past the maximum', () => {
  const full = Array.from({ length: PLAYLIST_MAX }, (_, index) => `cam-${index}`);
  assert.equal(togglePlaylistId(full, 'extra').length, PLAYLIST_MAX);
});

test('adds many without duplicates and keeps existing order first', () => {
  assert.deepEqual(addPlaylistIds(['b', 'a'], ['a', 'c', 'b', 'd']), ['b', 'a', 'c', 'd']);
});

test('moves a camera up and down within bounds', () => {
  const ids = ['a', 'b', 'c'];
  assert.deepEqual(movePlaylistId(ids, 'c', -1), ['a', 'c', 'b']);
  assert.deepEqual(movePlaylistId(ids, 'a', 1), ['b', 'a', 'c']);
  assert.equal(movePlaylistId(ids, 'a', -1), ids);
  assert.equal(movePlaylistId(ids, 'c', 1), ids);
  assert.equal(movePlaylistId(ids, 'missing', 1), ids);
});

test('resolves cameras in playlist order and skips missing ones', () => {
  const cameras = [camera('a'), camera('b'), camera('c')];
  assert.deepEqual(resolvePlaylistCameras(['c', 'gone', 'a'], cameras).map((item) => item.id), ['c', 'a']);
});

test('snapshot url stays on the allowlisted proxy and adds a refresh bucket', () => {
  const url = playlistSnapshotUrl(camera('a'), '123');
  assert.ok(url?.startsWith('/api/proxy/snapshot?url='));
  assert.ok(url?.endsWith('&r=123'));
  assert.equal(playlistSnapshotUrl({ ...camera('a'), streamUrl: '' }), null);
});
