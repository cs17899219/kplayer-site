import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { checkSource, profiles } from './live.js';
import { base, readLocal, sourceIds, sources } from './subscription.js';

test('every subscribed script compiles and has a probe; reject duplicate or foreign ext', () => {
  for (const id of sources) {
    const filename = `${id}.js`;
    new vm.Script(readLocal(filename).toString(), { filename });
    assert.ok(profiles[id]?.hosts.length, id);
  }
  const site = { name: 'Test', type: 3, api: 'csp_test', ext: `${base}test.js` };
  assert.deepEqual(sourceIds({ sites: [site] }), ['test']);
  assert.throws(() => sourceIds({ sites: [site, site] }));
  for (const ext of [`${base}../test.js`, `${base}test.js?x`, 'https://other.example/sources/test.js']) {
    assert.throws(() => sourceIds({ sites: [{ ...site, ext }] }));
  }
});

// Exercise the actual local plugins; no network, no real media or cookies.
async function run(id, ...pages) {
  let count = 0;
  const result = await checkSource(id, async () => {
    const page = pages[count++];
    return page instanceof Response ? page : new Response(page);
  });
  assert.equal(count, pages.length, result.detail);
  return result;
}

const libvioCard = '<a class="stui-vodlist__thumb" href="/detail/1" title="剧"><span class="text-right">更新至08集</span></a>';
const fallback = '<a href="/w/1-1-1.html">立即播放</a>';

test('one fallback or duplicate links cannot pass as a multi-episode series', async () => {
  const single = await run('libvio', libvioCard, fallback);
  assert.equal(single.status, 'FAIL');
  assert.match(single.detail, /不足两集/);
  const duplicate = await run('libvio', libvioCard, `
    <div class="playlist-panel"><div class="panel-head"><h3>HD</h3></div>
    <ul class="stui-content__playlist"><li><a href="/w/1">01</a></li><li><a href="/w/1">02</a></li></ul></div>`);
  assert.match(duplicate.detail, /重复选集地址/);
  const unknown = await run('libvio', libvioCard.replace('更新至08集', '更新至01集'), fallback);
  assert.equal(unknown.status, 'INCONCLUSIVE');
});

test('challenges, HTTP errors, rate limits and timeouts are not a pass', async () => {
  const challenge = 'browser verification required';
  assert.equal((await run('libvio', challenge)).status, 'CHALLENGE');
  const timeout = await checkSource('ai', async () => { throw new DOMException('private', 'TimeoutError'); });
  assert.equal(timeout.status, 'TIMEOUT');
  assert.doesNotMatch(timeout.detail, /private/);
  assert.equal((await run('xlys', new Response('', { status: 522 }))).status, 'HTTP 522');
  assert.equal((await run('4kav', new Response('<title>Attention Required!</title>', {
    status: 403, headers: { server: 'cloudflare' },
  }))).status, 'HTTP 403');
  assert.equal((await run('4kav', new Response(challenge, { status: 429 }))).status, 'RATE_LIMIT');
  assert.equal((await run('libvio', new Response(challenge, { status: 522 }))).status, 'HTTP 522');
  const error = await checkSource('ai', async () => { throw new Error('private diagnostic'); });
  assert.equal(error.status, 'NETWORK');
  assert.doesNotMatch(error.detail, /private diagnostic/);
});

const media = 'https://media.example/show.m3u8?token=private';
test('one verified session serves subsequent requests and closes even on failure', async () => {
  const challenge = () => new Response('', { status: 403, headers: { 'cf-mitigated': 'challenge' } });
  for (const repeated of [false, true]) {
    const pages = repeated ? [challenge()] : [
      new Response(libvioCard),
      new Response(`<div class="vod-head-meta"><span class="vod-eyebrow__item">2026</span></div>
        <div class="playlist-panel"><div class="panel-head"><h3>HD</h3></div>
        <ul class="stui-content__playlist"><li><a href="/w/1">1</a></li><li><a href="/w/2">2</a></li></ul></div>`),
      new Response(`<script>var player_aaaa={"url":"${media}"}</script>`),
      new Response(libvioCard.replace('title="剧"', 'title="狂飙"')),
    ];
    let opened = 0, closed = 0, initial = 0;
    const result = await checkSource('libvio', async () => { initial++; return challenge(); },
      async (url, ua, selector) => {
        opened++;
        assert.equal(url, 'https://www.libvio.to/');
        assert.match(ua, /Chrome/);
        assert.equal(selector, 'a.stui-vodlist__thumb');
        return {
          request: async (target, init) => {
            assert.equal(target.origin, 'https://www.libvio.to');
            assert.equal(init.headers.get('user-agent'), ua);
            return pages.shift();
          },
          close: () => closed++,
        };
      });
    assert.equal(result.status, repeated ? 'CHALLENGE' : 'PASS', result.detail);
    assert.deepEqual([initial, opened, closed, pages.length], [1, 1, 1, 0]);
    assert.doesNotMatch(result.detail, /private|token/);
  }
});

test('browser refusal, server status and timeout stop before retrying the plugin request', async () => {
  for (const [problem, expected] of [
    [new Error('private browser failure'), 'CHALLENGE'],
    [new DOMException('private', 'TimeoutError'), 'TIMEOUT'],
    [{ statusCode: 429 }, 'RATE_LIMIT'],
    [{ statusCode: 522 }, 'HTTP 522'],
  ]) {
    let requests = 0;
    const result = await checkSource('libvio', async () => {
      requests++;
      return new Response('browser verification required', { status: 403 });
    }, async () => { throw problem; });
    assert.equal(result.status, expected);
    assert.equal(requests, 1);
    assert.doesNotMatch(result.detail, /private/);
  }
});

const card4k = '<div id="MainContent_newestlist"><div class="virow"><div class="NTMitem"><div class="title"><a href="/tv/1"><h2>狂飙</h2></a></div></div></div></div>';
const cardDb = '<div class="myui-vodlist__box"><a class="myui-vodlist__thumb" title="狂飙" href="/voddetail/1"></a></div>';
const cardAge = { id: 1, name: '火影', uptodate: '第02集' };

for (const [id, pages] of Object.entries({
  xlys: [
    '<div class="movie-card"><a href="/show/1"></a><div class="card-info"><h4>狂飙</h4></div></div>',
    `<h1>剧 (2025)</h1><div class="info-item"><span class="info-label">集数：</span><span class="info-value">8</span></div>
      <a class="play-item" href="/play/1">第1集</a><a class="play-item" href="/play/2">第2集</a>`,
    'var pid = 2;',
    JSON.stringify({ data: { url3: media } }),
    '<div class="xl-result-item"><a class="xl-result-name" href="/show/1">狂飙</a></div>',
  ],
  duboku: [
    cardDb,
    '<div id="playlist1"><a href="/vodplay/1">1</a><a href="/vodplay/2">2</a></div>',
    `<script>var player_data={"url":"${media}"}</script>`,
    cardDb,
  ],
  agedm: [
    JSON.stringify({ videos: [cardAge] }),
    JSON.stringify({
      player_label_arr: { m3u8: 'A' }, player_jx: { zj: 'https://m3u8.wuzhoupai.com:8443/' }, player_vip: {},
      video: { playlists: { m3u8: [['01', '1'], ['02', '2']], xigua: [['01', 'token']] } },
    }),
    `Vurl = '${media}'`,
    JSON.stringify({ data: { videos: [cardAge] } }),
  ],
  '4kav': [
    card4k,
    `<ul id="rtlist">
      <li><span>1</span><img src="https://4k-av.com/tv/1/screenshot.jpg"></li>
      <li><span>2</span><img src="https://4k-av.com/tv/2/screenshot.jpg"></li>
    </ul>`,
    `<div id="MainContent_videowindow"><video><source src="${media}"></video></div>`,
    card4k,
  ],
})) {
  test(`${id}: list, distinct episodes, playback resolution and search`, async () => {
    const result = await run(id, ...pages);
    assert.equal(result.status, 'PASS', result.detail);
    assert.match(result.detail, /各线集数=2 /);
    assert.doesNotMatch(result.detail, /token|private/);
  });
}
