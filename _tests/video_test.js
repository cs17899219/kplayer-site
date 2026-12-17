import assert from 'node:assert/strict';
import test from 'node:test';
import { loadPlugin } from './live.js';

const reply = data => ({ statusCode: 200, data: JSON.stringify(data) });

test('ole: five-method chain, pagination, free episodes and fresh playback metadata', async () => {
  const requests = [];
  let version = 0;
  const call = loadPlugin('ole', { async get(url) {
    requests.push(url);
    if (url.includes('/detail/')) {
      version++;
      return reply({ code: 200, data: { vip: false, urls: [
        { title: '第1集', url: `https://media.example.org/${version}/1.m3u8`, vip: false },
        { title: '第2集', url: `https://media.example.org/${version}/2.m3u8`, vip: false },
        { title: '付费集', url: 'https://media.example.org/vip.m3u8', vip: true },
      ] } });
    }
    const list = [
      { id: 12, name: '爱情测试', pic: 'poster.jpg', remarks: '更新至第2集', vip: false },
      { id: 13, name: '付费', pic: 'poster.jpg', vip: true },
    ];
    return reply({ code: 200, data: url.includes('/search/') ? { data: [{ type: 'vod', list }] } : { list } });
  } });
  const config = await call('getConfig');
  assert.equal(config.tabs.length, 5);
  const cards = await call('getCards', { ...config.tabs[1].ext, page: 2 });
  assert.equal(cards.list.length, 1);
  assert.ok(requests.at(-1).includes('/update/2/48?'));
  const genre = cards.filter[0].value.find(option => option.n === '国产剧');
  await call('getCards', { id: 2, filters: { cateId: genre.v, area: '大陆', year: '2025', by: 'hot' } });
  assert.ok(requests.at(-1).includes('/%E5%A4%A7%E9%99%86/2/202/2025/hot/1/48?'));
  await assert.rejects(call('getCards', { id: 2, filters: { by: '../' } }), /invalid filter/);
  const tracks = (await call('getTracks', cards.list[0].ext)).list[0].tracks;
  assert.equal(tracks.length, 2);
  assert.equal(new Set(tracks.map(t => t.ext.url)).size, 2);
  assert.ok(tracks.every(t => !t.ext.url.includes('.m3u8')));
  const play = await call('getPlayinfo', tracks[1].ext);
  assert.equal(play.urls[0], 'https://media.example.org/2/2.m3u8');
  assert.equal((await call('search', { text: '爱情 /', page: 3 })).list.length, 1);
  assert.ok(requests.at(-1).includes('/%E7%88%B1%E6%83%85%20%2F/vod/0/3/48?'));
  await assert.rejects(call('getPlayinfo', { ...tracks[1].ext, title: '旧集名' }), /order changed/);
  await assert.rejects(call('getCards', { id: 2, page: 0 }), /page/);
  await assert.rejects(call('getTracks', { id: '../private' }), /identifier/);
  await assert.rejects(call('getPlayinfo', { id: '12', index: -1 }), /episode/);
});

test('ole: HTTP, malformed catalog and private media fail instead of returning empty success', async () => {
  const forbidden = loadPlugin('ole', { get: async () => ({ statusCode: 429, data: '' }) });
  await assert.rejects(forbidden('getCards', { id: 2 }), /HTTP 429/);
  const malformed = loadPlugin('ole', { get: async () => reply({ code: 200, data: {} }) });
  await assert.rejects(malformed('getCards', { id: 2 }), /missing catalog/);
  const nullResponse = loadPlugin('ole', { get: async () => reply(null) });
  await assert.rejects(nullResponse('getCards', { id: 2 }), /API rejected/);
  for (const url of ['http://127.0.0.1/a.m3u8', 'http://router.lan/a.m3u8',
    'http://router.home.arpa/a.m3u8', 'https://media.example.org:99999/a', 'https://media.example.org/a\u0000b']) {
    const privateMedia = loadPlugin('ole', { get: async () => reply({ code: 200, data: { urls: [
      { title: '第1集', url },
    ] } }) });
    await assert.rejects(privateMedia('getTracks', { id: '12' }), /public URL/);
  }
});

function iyfMock(options = {}) {
  const requests = [];
  let plays = 0;
  const call = loadPlugin('iyftv', { async get(url) {
    requests.push(url);
    if (url === 'https://www.iyf.tv') return { statusCode: 200, data: options.html ||
      '<script>var injectJson = {"config":[{"pConfig":{"publicKey":"synthetic-public","privateKey":"synthetic-private"}}]};</script>' };
    let info;
    if (url.includes('languagesplaylist')) info = { playList: options.playList || [
      { name: '第1集', key: 'ep1' }, { name: '第2集', key: 'ep2' },
    ] };
    else if (url.includes('/video/play?')) info = { flvPathList: options.paths || [
      { isHls: true, result: `https://media.example.org/${++plays}.m3u8?quality=hd` },
    ] };
    else info = { result: [{ key: 'series1', contxt: 'series1', title: '爱情测试', image: 'https://images.example.org/1.jpg', imgPath: 'https://images.example.org/1.jpg', lastName: '02集全', cid: '剧情' }] };
    return reply(options.envelope || { ret: 200, data: { code: 200, info: [info] } });
  } });
  return { call, requests };
}

test('iyftv: static categories, lazy config, paginated chain and playback refresh', async () => {
  const { call, requests } = iyfMock();
  const config = await call('getConfig');
  assert.equal(config.tabs.length, 7);
  assert.equal(requests.length, 0);
  const cards = await call('getCards', { ...config.tabs[1].ext, page: 2 });
  assert.equal(cards.list[0].vod_id, 'series1');
  assert.equal(cards.list[0].vod_remarks, '02集全');
  assert.ok(requests.at(-1).includes('page=2&'));
  const tracks = (await call('getTracks', cards.list[0].ext)).list[0].tracks;
  assert.equal(tracks.length, 2);
  assert.equal(new Set(tracks.map(t => t.ext.url)).size, 2);
  assert.equal(tracks[1].ext.url, 'https://www.iyf.tv/play/ep2');
  assert.match((await call('getPlayinfo', tracks[1].ext)).urls[0], /^https:\/\/media\.example\.org\/1\.m3u8\?quality=hd&vv=/);
  assert.match((await call('getPlayinfo', tracks[1].ext)).urls[0], /\/2\.m3u8\?/);
  assert.equal(requests.filter(url => url === 'https://www.iyf.tv').length, 1);
  assert.equal((await call('search', { text: '爱情 /', page: 3 })).list[0].vod_name, '爱情测试');
  assert.ok(requests.at(-1).includes('page=3&'));
  assert.ok(requests.at(-1).includes('tags=%E7%88%B1%E6%83%85%20%2F'));
});

test('iyftv: strict data parsing and unavailable/unsafe playback reject', async () => {
  await assert.rejects(iyfMock({ html: '<script>var injectJson = {config: runCode()};</script>' }).call('getCards', { id: '4' }), /strict JSON/);
  await assert.rejects(iyfMock({ envelope: { ret: 403, data: { info: [{}] } } }).call('search', { text: '爱情' }), /envelope/);
  await assert.rejects(iyfMock({ playList: [{ key: 'ep1', name: '1' }, { key: 'ep1', name: '2' }] }).call('getTracks', { key: 'series1' }), /duplicate/);
  await assert.rejects(iyfMock({ paths: [] }).call('getPlayinfo', { key: 'ep1' }), /no HLS/);
  for (const result of ['http://127.0.0.1/a.m3u8', 'https://user:pass@example.org/a', 'https://media.example.org/a\\b']) {
    await assert.rejects(iyfMock({ paths: [{ isHls: true, result }] }).call('getPlayinfo', { key: 'ep1' }), /URL/);
  }
  await assert.rejects(iyfMock().call('getTracks', { key: '../private' }), /ID/);
  await assert.rejects(iyfMock().call('getCards', { id: '4', page: 0 }), /page/);
});
