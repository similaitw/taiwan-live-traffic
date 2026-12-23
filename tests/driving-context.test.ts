import assert from 'node:assert/strict';
import test from 'node:test';
import { computeDrivingContext, normalizeContextPoints } from '../lib/driving-context';
import { moenvTimeToIso, normalizeMoenvAqi } from '../lib/air-quality';
import { aqiLevel } from '../lib/air-quality-level';
import type { RainfallStation } from '../types/rainfall';
import type { TrafficFlowMapSegment } from '../types/traffic-flow';

const yilanCamera = { id: 'cam-1', lat: 24.676, lng: 121.770, type: 'provincial' };

test('normalizes MOENV AQI records and skips rows without coordinates', () => {
  const stations = normalizeMoenvAqi({
    records: [
      { sitename: '宜蘭', county: '宜蘭縣', aqi: '32', status: '良好', 'pm2.5': '8', pm10: '15', pollutant: '', longitude: '121.746794', latitude: '24.747917', publishtime: '2026/12/23 08:00:00', siteid: '65' },
      { sitename: '壞資料', aqi: '50' },
    ],
  });
  assert.equal(stations.length, 1);
  assert.equal(stations[0]!.aqi, 32);
  assert.equal(stations[0]!.pm25, 8);
  assert.equal(stations[0]!.pollutant, undefined);
  assert.equal(stations[0]!.publishedAt, '2026-12-23T08:00:00+08:00');
  assert.equal(moenvTimeToIso('bad'), 'bad');
});

test('maps AQI values to the official levels', () => {
  assert.equal(aqiLevel(30).label, '良好');
  assert.equal(aqiLevel(80).label, '普通');
  assert.equal(aqiLevel(120).label, '對敏感族群不健康');
  assert.equal(aqiLevel(undefined).label, '無資料');
});

test('finds nearby air and rain stations within range only', () => {
  const rain: RainfallStation = { id: 'r1', name: '羅東', lat: 24.68, lng: 121.77, rainfall: { past1Hr: 2.5 }, source: 'cwa' };
  const farRain: RainfallStation = { id: 'r2', name: '台東', lat: 22.75, lng: 121.15, rainfall: { past1Hr: 9 }, source: 'cwa' };
  const contexts = computeDrivingContext([yilanCamera], {
    airStations: [{ id: 'a1', name: '宜蘭', lat: 24.7479, lng: 121.7468, aqi: 32, source: 'moenv' }],
    rainfallStations: [farRain, rain],
  });
  assert.equal(contexts['cam-1']!.rain!.station, '羅東');
  assert.equal(contexts['cam-1']!.rain!.past1Hr, 2.5);
  assert.equal(contexts['cam-1']!.air!.station, '宜蘭');
  assert.ok(contexts['cam-1']!.air!.distanceKm < 10);
  assert.equal(contexts['cam-1']!.traffic, undefined);

  const far = computeDrivingContext([{ id: 'x', lat: 22.0, lng: 120.7 }], { rainfallStations: [rain] });
  assert.equal(far.x!.rain, undefined);
});

test('matches freeway cameras to the nearest section in the same direction', () => {
  const base = { travelTime: 60, source: 'freeway-open-data' as const };
  const southbound: TrafficFlowMapSegment = { ...base, sectionId: 'S1', roadName: '國道5號', roadDirection: 'S', sectionName: '頭城-宜蘭', travelSpeed: 85, congestionLevel: 1, paths: [[[24.8601, 121.8101], [24.8701, 121.8201]]] };
  const northbound: TrafficFlowMapSegment = { ...base, sectionId: 'N1', roadName: '國道5號', roadDirection: 'N', sectionName: '宜蘭-頭城', travelSpeed: 20, congestionLevel: 4, paths: [[[24.8600, 121.8100], [24.8700, 121.8200]]] };
  const contexts = computeDrivingContext(
    [{ id: 'f1', lat: 24.8600, lng: 121.8100, type: 'freeway', direction: '南向' }, { id: 'p1', lat: 24.86, lng: 121.81, type: 'provincial' }],
    { flowSegments: [northbound, southbound] },
  );
  assert.equal(contexts.f1!.traffic!.speed, 85);
  assert.equal(contexts.f1!.traffic!.section, '頭城-宜蘭');
  assert.equal(contexts.p1!.traffic, undefined);
});

test('sanitizes posted points', () => {
  const points = normalizeContextPoints([{ id: 'a', lat: 24, lng: 121 }, { id: '', lat: 1, lng: 1 }, { id: 'b', lat: 'x', lng: 1 }, { id: 'c', lat: 200, lng: 1 }, 'bad']);
  assert.deepEqual(points.map((point) => point.id), ['a']);
  assert.equal(normalizeContextPoints(Array.from({ length: 80 }, (_, index) => ({ id: `p${index}`, lat: 24, lng: 121 }))).length, 60);
});
