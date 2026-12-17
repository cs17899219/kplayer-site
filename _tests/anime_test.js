import assert from 'node:assert/strict';
import test from 'node:test';
import { loadPlugin } from './live.js';

const SITE = 'https://www.7sefun.top';
const card = `<div class="video"><a class="video-wrapper" href="/voddetail/10.html"></a>
  <div class="video-name">魔女</div><img class="videoimg" src="/poster.jpg" alt="魔女">
  <span class="video-view">更新至11集</span></div>`;
const detail = `<div class="chat-stream"><div class="chat-header anim"><span class="chat-stream-bfq">七色A线</span></div>
  <div class="chat-header anim"><span class="chat-stream-bfq">七色B线</span></div></div>
  <div class="vod-play-list-container"><a href="/vodplay/10-1-1.html">1</a><a href="/vodplay/10-1-2.html">2</a></div>
  <div class="vod-play-list-container"><a href="/vodplay/10-2-1.html">1</a><a href="/vodplay/10-2-2.html">2</a></div>`;
const player = (encrypt = 2, value = 'ali_example') => '<script>var player_aaaa=' + JSON.stringify({
  encrypt, from: 'ndx', url: encrypt === 2 ? Buffer.from(encodeURIComponent(value)).toString('base64') : value,
}) + '</script>';

function plugin(...responses) {
  const requests = [];
  const call = loadPlugin('7sefun', {
    async get(url) {
      requests.push(url);
      assert.ok(url.startsWith(SITE + '/'), 'only reviewed site requests');
      const response = responses.shift();
      assert.notEqual(response, undefined, 'unexpected request');
      return typeof response === 'string' ? { data: response, statusCode: 200 } : response;
    },
  });
  return { call, requests, remaining: () => responses.length };
}

test('7sefun complete ABI, grouped episode URLs and fresh safe player extraction', async () => {
  const media = 'https://media.example/video?id=synthetic';
  const redirect = '<script>window.location.href="/addons/dp/player/art.php?from=ndx&url=ali_example";</script>';
  // This is deliberately not JSON: upstream object literals must not be executed.
  const config = `<script>var config = {"api": '/index.php/danmu', "url": ${JSON.stringify(media)}, 'state':"0",}; if (self.frameElement) { throw 1; }</script>`;
  const p = plugin(card, detail, player(), redirect, config, player(), redirect, config, card);
  const cfg = await p.call('getConfig');
  assert.equal(cfg.tabs.length, 4);
  const cards = await p.call('getCards', { ...cfg.tabs[0].ext, page: 1 });
  assert.equal(cards.list[0].vod_pic, SITE + '/poster.jpg');
  assert.equal(cards.list[0].ext.url, SITE + '/voddetail/10.html');
  const tracks = await p.call('getTracks', cards.list[0].ext);
  assert.deepEqual(tracks.list.map(g => [g.title, g.tracks.length]), [['七色A线', 2], ['七色B线', 2]]);
  assert.equal(new Set(tracks.list.flatMap(g => g.tracks.map(t => t.ext.url))).size, 4);
  for (let i = 0; i < 2; i++) {
    const result = await p.call('getPlayinfo', tracks.list[1].tracks[1].ext);
    assert.deepEqual(result.urls, [media]);
    assert.equal(result.headers[0].Referer, SITE + '/');
  }
  assert.equal((await p.call('search', { text: '魔女', page: 2 })).list[0].vod_name, '魔女');
  assert.match(p.requests.at(-1), /%E9%AD%94%E5%A5%B3----------2---\.html$/);
  assert.equal(p.remaining(), 0);
});

test('7sefun only falls back on explicit unavailability to the same episode of the other line', async () => {
  const redirect = '<script>window.location.href="/addons/dp/player/art.php?from=lmm";</script>';
  const failed = '<title>DPlayer+ 解析失败！！！</title>';
  const media = 'https://media.example/a.mp4';
  const p = plugin(detail, player(), redirect, failed, player(0, media));
  const { list } = await p.call('getTracks', { url: SITE + '/voddetail/10.html' });
  const ext = list[0].tracks[1].ext;
  assert.equal(ext.alternate, list[1].tracks[1].ext.url);
  assert.deepEqual((await p.call('getPlayinfo', ext)).urls, [media]);
  assert.equal(p.requests.at(-1), ext.alternate);
  const single = plugin(player(), redirect, failed);
  assert.deepEqual(await single.call('getPlayinfo', { url: ext.url }), { sourceFailure: { reason: 'unavailable' } });
  const mismatch = plugin(player(), redirect, failed);
  await assert.rejects(mismatch.call('getPlayinfo', { ...ext, alternate: list[1].tracks[0].ext.url }), /不匹配/);
  const limited = plugin({ statusCode: 429 });
  assert.deepEqual(await limited.call('getPlayinfo', ext), { sourceFailure: { reason: 'http', statusCode: 429 } });
  assert.equal(limited.requests.length, 1);
});

test('7sefun preserves category pagination and filter contract', async () => {
  const filter = `<div class="filter-focus"><div class="filter-list"><b>类型：</b><ul><li><a>全部</a></li><li><a>恋爱</a></li></ul></div></div>
    <div class="view-filter"><b>排序：</b><a class="order" href="/vodshow/1--hits------1---.html">人气</a></div>`;
  const p = plugin(card + filter);
  const result = await p.call('getCards', { id: '5', page: 3, filters: { type: '恋爱', year: '2025', order: 'hits' } });
  assert.equal(p.requests[0], SITE + '/vodshow/5--hits-%E6%81%8B%E7%88%B1-----3---2025.html');
  assert.deepEqual(result.filter, [
    { key: 'type', name: '类型', value: [{ n: '全部', v: '' }, { n: '恋爱', v: '恋爱' }] },
    { key: 'order', name: '排序', value: [{ n: '人气', v: 'hits' }] },
  ]);
});

test('7sefun direct encoded media, errors and empty search are distinguished', async () => {
  for (const encoding of [0, 1, 2]) {
    const url = 'https://media.example/show.m3u8?x=synthetic';
    const value = encoding === 1 ? encodeURIComponent(url) : url;
    const p = plugin(player(encoding, value));
    assert.deepEqual((await p.call('getPlayinfo', { url: SITE + '/vodplay/10-1-2.html' })).urls, [url]);
  }
  for (const body of ['', '<html>unknown layout</html>', '请输入验证码',
    '<div class="filter-focus"></div><div class="videos"><div class="new-card">魔女</div></div>',
    '<p>暂无服务，请稍后再试</p>']) {
    await assert.rejects(plugin(body).call('search', { text: '魔女' }));
  }
  assert.deepEqual(await plugin('<div class="videos"></div>').call('search', { text: '不存在' }), { list: [] });
  await assert.rejects(plugin({ statusCode: 429, data: 'rate limit' }).call('getCards', { id: '1' }), /HTTP 429/);
  await assert.rejects(plugin('<html></html>').call('getTracks', { url: SITE + '/voddetail/10.html' }), /没有解析到选集/);
});

test('7sefun rejects untrusted fetch targets and non-public media without executing scripts', async () => {
  for (const url of ['https://evil.example/voddetail/10.html', '//evil.example/voddetail/10.html', SITE + '@evil.example/voddetail/10.html']) {
    const p = plugin();
    await assert.rejects(p.call('getTracks', { url }), /站内地址无效/);
    assert.equal(p.requests.length, 0);
  }
  const p = plugin(player(), '<script>window.location.href="https://evil.example/art.php";</script>');
  await assert.rejects(p.call('getPlayinfo', { url: SITE + '/vodplay/10-1-1.html' }), /站内地址无效/);
  assert.equal(p.requests.length, 2);
  for (const media of ['http://127.0.0.1/a.mp4', 'https://user:secret@media.example/a.mp4',
    'http://router.local/a.mp4', 'https://cdn.example:99999/a.mp4', 'javascript:alert(1)']) {
    const q = plugin(player(), '<script>window.location.href="/addons/dp/player/art.php?x=1";</script>',
      '<script>var config = {"url":' + JSON.stringify(media) + '};</script>');
    await assert.rejects(q.call('getPlayinfo', { url: SITE + '/vodplay/10-1-1.html' }), /地址无效/);
  }
  const q = plugin(player(), '<script>window.location.href="/addons/dp/player/art.php?x=1";</script>',
    '<script>var config = {"url": (function(){ throw Error("executed"); })()};</script>');
  await assert.rejects(q.call('getPlayinfo', { url: SITE + '/vodplay/10-1-1.html' }), /缺少媒体地址/);
});
