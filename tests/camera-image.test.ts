import assert from 'node:assert/strict';
import test from 'node:test';
import { cameraLiveSource, cameraSnapshotSource, directCameraUrl } from '../lib/camera-image';
import type { Camera } from '../types/camera';

const freeway: Camera = { id: 'freeway-1', name: '國5', type: 'freeway', lat: 24.8, lng: 121.8, streamUrl: 'http://cctvs.freeway.gov.tw/live-view/mjpg/video.cgi?camera=50300' };
const provincial: Camera = { id: 'provincial-1', name: '台9', type: 'provincial', lat: 24.6, lng: 121.7, streamUrl: 'https://cctv-ss02.thb.gov.tw:443/T9-091K+150' };

test('freeway images load directly over https in the browser', () => {
  const source = cameraSnapshotSource(freeway);
  assert.equal(source?.direct, true);
  assert.equal(source?.src, 'https://cctvs.freeway.gov.tw/live-view/mjpg/video.cgi?camera=50300');
  assert.equal(cameraLiveSource(freeway)?.direct, true);
});

test('other sources keep using the allowlisted proxy', () => {
  const source = cameraSnapshotSource(provincial, '42');
  assert.equal(source?.direct, false);
  assert.ok(source?.src.startsWith('/api/proxy/snapshot?url='));
  assert.ok(source?.src.endsWith('&r=42'));
  assert.ok(cameraLiveSource(provincial)?.src.startsWith('/api/proxy/image?url='));
});

test('only listed hosts may load directly', () => {
  assert.equal(directCameraUrl('https://evil.example.com/x.jpg'), null);
  assert.equal(directCameraUrl('https://user:pw@cctvs.freeway.gov.tw/x'), null);
  assert.equal(directCameraUrl('javascript:alert(1)'), null);
  assert.equal(directCameraUrl('not a url'), null);
});
