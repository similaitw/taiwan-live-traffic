import assert from 'node:assert/strict';
import test from 'node:test';
import {
  findXmlList,
  normalizeFreewayOpenLiveTraffic,
  normalizeFreewayOpenSections,
  parseFreewayXml,
} from '../lib/freeway-open-data';
import { normalizeFreewayMotc20Cctv } from '../lib/freeway';

const LIVE_XML = `<?xml version="1.0" encoding="utf-8"?>
<LiveTrafficList xmlns="http://traffic.transportdata.tw/standard/traffic/schema/">
  <UpdateTime>2026-12-23T08:00:00+08:00</UpdateTime>
  <LiveTraffics>
    <LiveTraffic>
      <SectionID>0001</SectionID>
      <TravelTime>120</TravelTime>
      <TravelSpeed>88</TravelSpeed>
      <CongestionLevelID>1</CongestionLevelID>
      <CongestionLevel>1</CongestionLevel>
      <DataCollectTime>2026-12-23T07:59:00+08:00</DataCollectTime>
    </LiveTraffic>
    <LiveTraffic>
      <SectionID>0002</SectionID>
      <TravelSpeed>23</TravelSpeed>
      <CongestionLevel>4</CongestionLevel>
    </LiveTraffic>
  </LiveTraffics>
</LiveTrafficList>`;

test('parses freeway open-data live traffic XML into flow segments', () => {
  const result = normalizeFreewayOpenLiveTraffic(parseFreewayXml(LIVE_XML));
  assert.equal(result.segments.length, 2);
  assert.equal(result.segments[0]!.sectionId, '0001');
  assert.equal(result.segments[0]!.travelSpeed, 88);
  assert.equal(result.segments[1]!.congestionLevel, 4);
  assert.equal(result.segments[1]!.dataCollectTime, '2026-12-23T08:00:00+08:00');
  assert.equal(result.segments[0]!.source, 'freeway-open-data');
});

test('handles a single-item XML list', () => {
  const parsed = parseFreewayXml('<A><Sections><Section><SectionID>9</SectionID></Section></Sections></A>');
  assert.equal(findXmlList(parsed, 'Sections', 'Section').length, 1);
});

test('joins freeway open-data sections with WKT shapes', () => {
  const sections = parseFreewayXml(`<SectionList><Sections><Section><SectionID>0001</SectionID><RoadID>000010</RoadID><RoadName>國道1號</RoadName><RoadDirection>S</RoadDirection><SectionName>基隆端-八堵</SectionName></Section></Sections></SectionList>`);
  const shapes = parseFreewayXml(`<SectionShapeList><SectionShapes><SectionShape><SectionID>0001</SectionID><Geometry>LINESTRING(121.74 25.13,121.72 25.12)</Geometry></SectionShape></SectionShapes></SectionShapeList>`);
  const result = normalizeFreewayOpenSections(sections, shapes);
  assert.equal(result.length, 1);
  assert.equal(result[0]!.roadName, '國道1號');
  assert.deepEqual(result[0]!.paths[0]![0], [25.13, 121.74]);
});

test('normalizes MOTC 2.0 freeway CCTV and keeps stream URLs on the allowlist', () => {
  const parsed = parseFreewayXml(`<CCTVList><CCTVs>
    <CCTV><CCTVID>CCTV-N1-S-0.630-M</CCTVID><VideoStreamURL>https://cctvs.freeway.gov.tw/live-view/mjpg/video.cgi?camera=10000</VideoStreamURL><PositionLon>121.7404</PositionLon><PositionLat>25.1288</PositionLat><RoadName>國道1號</RoadName><RoadDirection>S</RoadDirection><LocationMile>0K+630</LocationMile></CCTV>
    <CCTV><CCTVID>CCTV-BAD</CCTVID><VideoStreamURL>https://evil.example.com/x</VideoStreamURL><PositionLon>121.5</PositionLon><PositionLat>25.0</PositionLat></CCTV>
    <CCTV><CCTVID>NO-POS</CCTVID></CCTV>
  </CCTVs></CCTVList>`) as { CCTVList: { CCTVs: { CCTV: unknown[] } } };
  const cameras = normalizeFreewayMotc20Cctv(parsed.CCTVList.CCTVs.CCTV);
  assert.equal(cameras.length, 2);
  assert.equal(cameras[0]!.type, 'freeway');
  assert.equal(cameras[0]!.direction, '南向');
  assert.equal(cameras[0]!.mile, 0.63);
  assert.ok(cameras[1]!.streamUrl.startsWith('https://cctvs.freeway.gov.tw/'));
});

test('normalizes TDX freeway CCTV JSON with the same fields', async () => {
  const { normalizeTdxFreewayCctv } = await import('../lib/freeway');
  const cameras = normalizeTdxFreewayCctv({
    UpdateTime: '2026-12-23T08:00:00+08:00',
    CCTVs: [
      { CCTVID: 'CCTV-N5-S-30.000-M', VideoStreamURL: 'http://cctvs.freeway.gov.tw/live-view/mjpg/video.cgi?camera=50300', PositionLon: 121.79, PositionLat: 24.83, RoadName: '國道5號', RoadDirection: 'S', LocationMile: '30K+000' },
    ],
  });
  assert.equal(cameras.length, 1);
  assert.equal(cameras[0]!.id, 'freeway-CCTV-N5-S-30.000-M');
  assert.equal(cameras[0]!.road, '國5');
  assert.equal(normalizeTdxFreewayCctv([]).length, 0);
});
