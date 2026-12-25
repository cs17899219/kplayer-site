import assert from 'node:assert/strict';
import vm from 'node:vm';
import * as cheerio from 'cheerio';
import CryptoJS from 'crypto-js';
import { readLocal } from './subscription.js';

const pluginCode = readLocal('libvio.js').toString();
const challenge = {
  data: '403 Forbidden: browser verification required',
  statusCode: 403,
  finalUrl: 'https://www.libvio.to/',
};

function loadPlugin(responses, verified = true) {
  const requests = [];
  const safari = [];
  const send = async (method, url, body, options) => {
    requests.push({ method, url, body, options });
    const response = responses.shift();
    if (response instanceof Error) throw response;
    return response;
  };
  const context = {
    console: { log() {} },
    setTimeout: (callback) => setTimeout(callback, 0),
    createCheerio: () => cheerio,
    createCryptoJS: () => CryptoJS,
    $fetch: {
      get: (url, options) => send('GET', url, null, options),
      post: (url, body, options) => send('POST', url, body, options),
    },
    $utils: {
      openSafari: async (url, userAgent, options) => {
        safari.push({ url, userAgent, options });
        return verified;
      },
    },
    argsify: JSON.parse,
    jsonify: JSON.stringify,
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(pluginCode, context, { filename: 'libvio.js' });
  return { context, requests, safari };
}

const cardsHtml = `
  <a class="stui-vodlist__thumb" href="/detail/1" title="测试影片" data-original="cover.jpg">
    <span class="text-right">HD</span>
  </a>`;
const recovered = loadPlugin([challenge, { data: cardsHtml, statusCode: 200 }]);
const cards = JSON.parse(await recovered.context.getCards(JSON.stringify({
  url: '/type/2-1.html',
  page: 1,
})));
assert.equal(recovered.requests.length, 2);
assert.deepEqual(recovered.safari.map(({ url }) => url), ['https://www.libvio.to/']);
assert.match(recovered.safari[0].userAgent, /Chrome\/130/);
assert.equal(
  recovered.safari[0].options.autoCloseSelector,
  'a.stui-vodlist__thumb',
);
assert.equal(cards.list[0].vod_name, '测试影片');

const cancelled = loadPlugin([challenge], false);
await assert.rejects(cancelled.context.getCards(JSON.stringify({ url: '/' })), /verification/);
assert.equal(cancelled.requests.length, 1);

const blocked = loadPlugin([challenge, challenge]);
await assert.rejects(
  blocked.context.getCards(JSON.stringify({ url: '/type/2-1.html', page: 1 })),
  /LIBVIO browser verification failed/,
);
assert.equal(blocked.requests.length, 2);
assert.equal(blocked.safari.length, 1);

async function parseTracks(data) {
  const { context } = loadPlugin([{ data, statusCode: 200 }]);
  return JSON.parse(await context.getTracks(JSON.stringify({ url: 'https://www.libvio.to/detail/1' })));
}

const tracksHtml = ['BD5播放', 'HD5播放', 'BD播放']
  .map((title, index) => `
    <div class="playlist-panel">
      <div class="panel-head"><h3>${title}</h3></div>
      <ul class="stui-content__playlist"><li><a href="/w/${index}">第1集</a></li></ul>
    </div>`)
  .join('');
const tracks = await parseTracks(`
  <div class="vod-info"><div class="vod-meta">
    <span class="meta-item">2025</span><span class="meta-item">剧情，动作</span>
    <span class="meta-item">共 12 集</span>
  </div></div>${tracksHtml}`);
assert.deepEqual(tracks.list.map(({ title }) => title), ['BD5播放', 'HD5播放', 'BD播放']);
assert.deepEqual(tracks.metadata, { year: 2025, genres: ['剧情', '动作'], episodeCount: 12 });

const poster = '<a href="/w/1-1-1.html">立即播放</a>';
const tabbed = await parseTracks(`
  ${poster}
  <div class="vod-head-meta">
    <span class="vod-eyebrow__item">2026</span><span class="vod-eyebrow__item">日本,韩国</span>
    <span class="vod-eyebrow__item">共 8 集</span>
    <div class="vod-tags"><span class="vod-tag">剧情</span><span class="vod-tag">悬疑</span></div>
  </div>
  <div class="playlist-panel detail-playlist-card" style="display:none">
    <button class="detail-source-tab" data-sid="3">BD5播放</button>
    <button class="detail-source-tab" data-sid="4">HD5播放</button>
    <div class="detail-source-pane" data-sid="4"><ul class="stui-content__playlist">
      <li><a href="/w/1-4-1.html">第01集</a></li>
    </ul></div>
    <div class="detail-source-pane" data-sid="3"><ul class="stui-content__playlist">
      <li><a href="/w/1-3-1.html">第01集</a></li>
      <li><a href="/w/1-3-2.html">第02集</a></li>
    </ul></div>
  </div>`);
assert.deepEqual(tabbed.list.map(({ title, tracks }) => [title, tracks.map(t => t.name)]), [
  ['BD5播放', ['第01集', '第02集']], ['HD5播放', ['第01集']],
]);
assert.equal(tabbed.list[0].tracks[1].ext.url, 'https://www.libvio.to/w/1-3-2.html');
assert.equal(tabbed.list[1].tracks[0].ext.url, 'https://www.libvio.to/w/1-4-1.html');
assert.deepEqual(tabbed.metadata, { year: 2026, genres: ['剧情', '悬疑'], episodeCount: 8 });

const single = await parseTracks(poster);
assert.equal(single.list[0].tracks[0].ext.url, 'https://www.libvio.to/w/1-1-1.html');

// Playback failures must distinguish external conditions from plugin defects.
const playExt = JSON.stringify({ url: 'https://www.libvio.to/w/test' });
for (const [responses, expected] of [
  [[challenge, challenge], { reason: 'verification' }],
  [[{ data: 'Forbidden', statusCode: 403 }], { reason: 'http', statusCode: 403 }],
  [[Object.assign(new Error('network failed'), {
    sourceFailure: { reason: 'network' },
  })], { reason: 'network' }],
]) {
  const plugin = loadPlugin(responses);
  assert.deepEqual(JSON.parse(await plugin.context.getPlayinfo(playExt)), {
    sourceFailure: expected,
  });
}

const broken = loadPlugin([new TypeError('implementation failed')]);
await assert.rejects(broken.context.getPlayinfo(playExt), /implementation failed/);
const malformed = loadPlugin([{
  data: '<script>var player_aaaa={broken}</script>', statusCode: 200,
}]);
await assert.rejects(malformed.context.getPlayinfo(playExt), /JSON/);
const unknown = loadPlugin([{ data: '<html>unknown</html>', statusCode: 200 }]);
assert.deepEqual(JSON.parse(await unknown.context.getPlayinfo(playExt)), { urls: [] });

// Only a complete, inline player_aaaa JSON assignment supplies playback data.
const media = 'https://media.example/video.m3u8?part=1&quality=hd';
const formatted = loadPlugin([{
  statusCode: 200,
  data: `<!-- <script>var player_aaaa={"url":"https://decoy.example/1.mp4"}</script> -->
    <script>var player_data={"url":"https://decoy.example/2.mp4"}</script>
    <script type="text/javascript">
      var  player_aaaa = {
        "url": "${media}",
        "meta": { "label": "}" }
      } ;
    </script>`,
}]);
const play = JSON.parse(await formatted.context.getPlayinfo(playExt));
assert.deepEqual(play.urls, [media]);
assert.equal(play.headers[0].Referer, JSON.parse(playExt).url);
assert.equal(formatted.requests.length, 1);
for (const data of [
  '<script>var player_aaaa_extra={"url":"https://decoy.example/extra.mp4"}</script>',
  '<script>var player_aaaa={"url":"https://decoy.example/extra.mp4"}; run()</script>',
  '<script>var player_aaaa={"url":["https://decoy.example/array.mp4"]}</script>',
  '<script>var player_aaaa={"from":"ty_new1","url":" "}</script>',
  '<script>var player_aaaa={"from":"constructor","url":"unknown"}</script>',
]) {
  const invalid = loadPlugin([{ data, statusCode: 200 }]);
  assert.deepEqual(JSON.parse(await invalid.context.getPlayinfo(playExt)), { urls: [] });
  assert.equal(invalid.requests.length, 1);
}

for (const parserPage of [
  '"parseUrl":"/parse" "rawUrl":"resource"',
  "var PARSE_URL='/parse'; var PARSE_BODY=JSON.stringify({url:'resource'});",
]) {
  const plugin = loadPlugin([
    { data: '<script>var player_aaaa={"url":"token","from":"ty_new1"}</script>', statusCode: 200 },
    { data: parserPage, statusCode: 200 },
    { data: JSON.stringify({ fatal: true }), statusCode: 200 },
  ]);
  assert.deepEqual(JSON.parse(await plugin.context.getPlayinfo(playExt)), {
    sourceFailure: { reason: 'unavailable' },
  });
  assert.equal(plugin.requests.length, 3);

  for (const statusCode of [429, 522]) {
    const stopped = loadPlugin([
      { data: '<script>var player_aaaa={"url":"token","from":"ty_new1"}</script>', statusCode: 200 },
      { data: parserPage, statusCode: 200 },
      { ...challenge, statusCode },
    ]);
    assert.deepEqual(JSON.parse(await stopped.context.getPlayinfo(playExt)), {
      sourceFailure: { reason: 'http', statusCode },
    });
    assert.equal(stopped.requests.length, 3);
    assert.equal(stopped.safari.length, 0);
  }

  for (const temporary of [
    Object.assign(new Error('network timeout'), { sourceFailure: { reason: 'network' } }),
    { data: 'unavailable', statusCode: 503 },
  ]) {
    const initial = [
      { data: '<script>var player_aaaa={"url":"token","from":"ty_new1"}</script>', statusCode: 200 },
      { data: parserPage, statusCode: 200 },
    ];
    const retry = loadPlugin([
      ...initial, temporary,
      { data: JSON.stringify({ url: 'https://media.example/video.m3u8' }), statusCode: 200 },
    ]);
    assert.deepEqual(JSON.parse(await retry.context.getPlayinfo(playExt)).urls, [
      'https://media.example/video.m3u8',
    ]);
    assert.equal(retry.requests.length, 4);

    const exhausted = loadPlugin([...initial, ...Array(6).fill(temporary)]);
    const result = JSON.parse(await exhausted.context.getPlayinfo(playExt));
    assert.equal(result.sourceFailure.reason, temporary.sourceFailure?.reason ?? 'http');
    assert.equal(exhausted.requests.length, 8);
  }
}

console.log('libvio challenge recovery, playlists, metadata and failure classification: PASS');
