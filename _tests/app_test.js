import assert from 'node:assert/strict';
import test from 'node:test';
import { loadPlugin } from './live.js';

function fixture(handler) {
  const requests = [];
  const invoke = loadPlugin('jianpian', {
    async get(url, options) {
      requests.push(url);
      assert.equal(new URL(url).origin, 'https://api.ztcgi.com');
      assert.equal(options.headers.Referer, 'https://api.ztcgi.com');
      if (url.includes('resourceDomainConfig')) return { statusCode: 200, data: JSON.stringify({ code: 1, data: { imgDomain: 'images.example.com' } }) };
      return handler(new URL(url));
    },
  });
  return { invoke, requests };
}
const ok = data => ({ statusCode: 200, data: JSON.stringify({ code: 1, data }) });
const card = { id: 12, jump_id: 12, title: '合成测试剧', path: '/poster.jpg', thumbnail: '/poster.jpg', mask: '更新至2集' };
const groups = suffix => ({ source_list_source: [
  { name: '候补', source_list: null },
  { name: 'P2P', source_key: 'back_source_list_p2p', source_list: [{ source_name: '1', url: 'ftp://unsupported.example/1' }] },
  { name: '高清', source_key: 'public', source_list: [1, 2].map(n => ({ source_name: `第${n}集`, url: `https://media.example.com/${n}.m3u8?revision=${suffix}` })) },
] });

test('jianpian complete ABI uses stable episode references and refetches playback', async () => {
  let version = 0;
  const { invoke, requests } = fixture(url => {
    if (url.pathname.endsWith('detailv2')) return ok(groups(++version));
    return ok([card]);
  });
  const cfg = await invoke('getConfig');
  assert.equal(cfg.tabs.length, 7);
  assert.ok(cfg.tabs.every(tab => tab.ext && typeof tab.ext === 'object'));
  const listed = await invoke('getCards', { id: 2, page: 2, filters: { area: '1', year: '162', sort: 'rating', cateId: '1' } });
  const request = new URL(requests[0]);
  assert.equal(request.searchParams.get('page'), '2');
  assert.equal(request.searchParams.get('year'), '162');
  assert.equal(request.searchParams.get('sort'), 'rating');
  assert.equal(listed.filter.length, 4);
  assert.equal(listed.list[0].vod_pic, 'https://images.example.com/poster.jpg');
  const tracks = await invoke('getTracks', listed.list[0].ext);
  assert.equal(tracks.list.length, 1);
  assert.equal(tracks.list[0].tracks.length, 2);
  assert.equal(new Set(tracks.list[0].tracks.map(track => track.ext.url)).size, 2);
  assert.ok(tracks.list[0].tracks.every(track => track.ext.url.startsWith('https://api.ztcgi.com/')));
  assert.doesNotMatch(JSON.stringify(tracks), /media\.example|revision/);
  const play = await invoke('getPlayinfo', tracks.list[0].tracks[1].ext);
  assert.equal(play.urls[0], 'https://media.example.com/2.m3u8?revision=2');
  assert.equal(play.headers.Referer, 'https://api.ztcgi.com');
  const found = await invoke('search', { text: '合成 & 测试', page: 3 });
  assert.equal(found.list[0].vod_id, '12');
  const search = new URL(requests.at(-1));
  assert.equal(search.searchParams.get('key'), '合成 & 测试');
  assert.equal(search.searchParams.get('page'), '3');
});

test('jianpian preserves homepage and editorial categories without invented pagination', async () => {
  const { invoke, requests } = fixture(url => ok(url.pathname.includes('dyTag') ? [{ name: '专题', dataList: [card] }, { name: '推荐', dataList: [card] }] : [card]));
  for (const id of ['home', 50, 99]) {
    assert.equal((await invoke('getCards', { id })).list.length, 1);
    const count = requests.length;
    assert.deepEqual((await invoke('getCards', { id, page: 2 })).list, []);
    assert.equal(requests.length, count);
  }
});

test('jianpian rejects HTTP/envelope/schema failures rather than false empty success', async () => {
  for (const response of [
    { statusCode: 429, data: '' }, { statusCode: 403, data: '' },
    { statusCode: 200, data: '<html>challenge</html>' },
    { statusCode: 200, data: '{"code":0,"data":[]}' }, ok({}),
  ]) {
    const { invoke } = fixture(() => response);
    await assert.rejects(invoke('getCards', { id: 2 }));
  }
  for (const data of [{}, { source_list_source: [] }, { source_list_source: [{ name: 'bad', source_list: [] }] }]) {
    const { invoke } = fixture(() => ok(data));
    await assert.rejects(invoke('getTracks', { id: 12 }));
  }
  const { invoke, requests } = fixture(() => ok([]));
  assert.deepEqual((await invoke('search', { text: '不存在' })).list, []);
  assert.equal(requests.length, 1);
});

test('jianpian refuses reordered or replaced episodes rather than playing the wrong selection', async () => {
  for (const change of ['episodes', 'groups', 'identity']) {
    let calls = 0;
    const { invoke } = fixture(() => {
      const data = groups(1);
      if (++calls > 1) {
        if (change === 'episodes') data.source_list_source[2].source_list.reverse();
        if (change === 'groups') data.source_list_source.reverse();
        if (change === 'identity') data.source_list_source[2].source_list[0].id = 'replacement';
      }
      return ok(data);
    });
    const tracks = await invoke('getTracks', { id: 12 });
    await assert.rejects(invoke('getPlayinfo', tracks.list[0].tracks[0].ext), /Episode/);
  }
});

test('jianpian rejects unsafe URLs and invalid inputs before requesting them', async () => {
  for (const unsafe of ['file:///tmp/1', 'http://127.0.0.1/1', 'https://localhost/1', 'https://host.local/1',
    'https://user:secret@public.example/1', 'https://public.example\\@127.0.0.1/1', 'https://public.example:99999/1']) {
    const data = groups(1);
    data.source_list_source[2].source_list[0].url = unsafe;
    const { invoke } = fixture(() => ok(data));
    await assert.rejects(invoke('getTracks', { id: 12 }), /Invalid public URL/);
  }
  const { invoke, requests } = fixture(() => { throw new Error('Unexpected request'); });
  for (const ext of [{ id: 'bad' }, { id: 2, page: 0 }, { id: 2, filters: { area: '../' } }]) {
    await assert.rejects(invoke('getCards', ext));
  }
  await assert.rejects(invoke('getTracks', { id: '12&other=1' }));
  await assert.rejects(invoke('getPlayinfo', { id: 12, sourceIndex: 1, episodeIndex: 0, url: 'https://evil.example/' }));
  assert.equal(requests.length, 0);
});
