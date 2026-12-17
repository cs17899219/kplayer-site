import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { loadPlugin } from './live.js';

const site = 'https://www.jpyy5.com';
const episode = { url: site + '/vod/play/12/sid/42' };
const media = 'https://ppvod01.kqgfbs.com/example.m3u8';
const sample = 'a'.repeat(32);
const html = '<script src="/_next/static/chunks/5055-abc.js"></script><a href="/vod/show/id/2/class/古装">古装</a>';
const config = 'throw Error("must not execute"); signKey:"' + sample + '"; "/anonymous/v2/video/episode/url"';
const ok = data => ({ statusCode: 200, data });
const reply = data => ok(JSON.stringify({ code: 200, data }));

function fixture(...responses) {
  const requests = [];
  const call = loadPlugin('jpyy', { async get(url, { headers }) {
    const target = new URL(url);
    requests.push(target);
    assert.equal(target.origin, site);
    if (target.pathname.startsWith('/api/')) {
      const params = [...target.searchParams].map(([k, v]) => k + '=' + v).join('&');
      const plain = params + '&key=' + sample + '&t=' + headers.t;
      const digest = createHash('md5').update(plain).digest('hex');
      assert.equal(headers.sign, createHash('sha1').update(digest).digest('hex'));
    }
    assert.ok(responses.length);
    return responses.shift();
  } });
  return { call, requests };
}

test('jpyy: read public config as data, sign decoded filters, keep episode IDs and refresh only free playback', async () => {
  const cards = { list: [{ vodId: 12, vodName: '爱情' }, { vodId: 2, vodName: '预告' }] };
  const detail = { vodId: 12, episodeList: [{ nid: 10, name: '1' }, { nid: 42, name: '2' }] };
  const { call, requests } = fixture(ok(html), ok(config), reply(cards), reply(detail),
    reply({ list: [{ needLogin: true, url: 'restricted' }, { needLogin: false, url: media }] }), reply(cards));
  const tab = (await call('getConfig')).tabs[1];
  const result = await call('getCards', { ...tab.ext, page: 2, filters: { class: '古装' } });
  assert.equal(requests.at(-1).searchParams.get('v_class'), '古装');
  assert.equal(requests.at(-1).searchParams.get('pageNum'), '2');
  assert.equal(result.list.length, 1);
  assert.equal(result.filter[0].value[1].v, '古装');
  const tracks = (await call('getTracks', result.list[0].ext)).list[0].tracks;
  assert.deepEqual(tracks[1].ext, episode);
  assert.deepEqual((await call('getPlayinfo', episode)).urls, [media]);
  assert.equal(requests.at(-1).searchParams.get('nid'), '42');
  assert.equal((await call('search', { text: '爱情 & 剧' })).list[0].vod_id, '12');
  assert.equal(requests.at(-1).searchParams.get('keyword'), '爱情 & 剧');
});

test('jpyy: cold start from search or a saved episode; refuse login-only, unsafe and malformed responses', async () => {
  const movie = 'https://ppvod021.zyxsuntech.com/movie.m3u8';
  const { call } = fixture(ok(html), ok(config), reply({ list: [] }), reply({ list: [{ needLogin: false, url: movie }] }),
    reply({ list: [{ needLogin: true, url: media }] }),
    reply({ list: [{ needLogin: false, url: media.replace('.com/', '.com@evil.example/') }] }),
    reply({ vodId: 12, episodeList: [] }));
  assert.deepEqual((await call('search', { text: '没有' })).list, []);
  assert.deepEqual((await call('getPlayinfo', episode)).urls, [movie]);
  assert.deepEqual(await call('getPlayinfo', episode), { sourceFailure: { reason: 'unavailable' } });
  await assert.rejects(call('getPlayinfo', episode), /媒体地址/);
  await assert.rejects(call('getTracks', { id: 12 }), /选集/);
  await assert.rejects(call('getPlayinfo', { url: 'https://evil.example/vod/play/12/sid/42' }), /选集地址/);
  const cold = fixture(ok(html), ok(config), { statusCode: 403, data: '' });
  assert.deepEqual(await cold.call('getPlayinfo', episode), { sourceFailure: { reason: 'http', statusCode: 403 } });
  await assert.rejects(fixture(ok(html), ok('run()')).call('getCards', { id: 2 }), /配置/);
});
