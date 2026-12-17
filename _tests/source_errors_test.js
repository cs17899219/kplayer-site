import assert from 'node:assert/strict';
import test from 'node:test';
import { loadPlugin } from './live.js';

// Exercise the plugin itself, without the checker's independent HTTP checks.
function plugin(id, pages, verified = false) {
  const requests = [];
  const browsers = [];
  async function send(url, options, body) {
    requests.push({ url, headers: options.headers, body });
    const page = pages.shift();
    if (page instanceof Error) throw page;
    assert.ok(page, 'unexpected request');
    return { data: '', statusCode: 200, respHeaders: {}, ...page };
  }
  const call = loadPlugin(id, { get: send, post: (url, body, options) => send(url, options, body) },
    async (url, ua) => {
      browsers.push({ url, ua });
      return verified;
    });
  return { call, requests, browsers };
}

test('new sources: playback forwards HTTP and host network failures, but not implementation errors', async () => {
  const episodes = {
    ole: { id: '12', index: 0, title: '1' },
    jpyy: { url: 'https://www.jpyy5.com/vod/play/12/sid/42' },
    saohuo: { url: 'https://shdy3.com/play/12-1-1.html' },
    iyftv: { key: 'ep1' },
    jianpian: { id: 12, sourceIndex: 0, episodeIndex: 0, url: 'https://api.ztcgi.com/api/video/detailv2?id=12&source=0&episode=0' },
    '7sefun': { url: 'https://www.7sefun.top/vodplay/12-1-1.html' },
    kuaikaw: { url: 'https://www.kuaikaw.cn/episode/12/42' },
  };
  for (const [id, ext] of Object.entries(episodes)) {
    const limited = plugin(id, [{ statusCode: 429 }]);
    assert.deepEqual(await limited.call('getPlayinfo', ext), { sourceFailure: { reason: 'http', statusCode: 429 } }, id);
    assert.equal(limited.requests.length, 1);
    const sourceFailure = { reason: 'network' };
    const network = Object.assign(new Error('offline'), { sourceFailure });
    assert.deepEqual(await plugin(id, [network]).call('getPlayinfo', ext), { sourceFailure }, id);
    await assert.rejects(plugin(id, [new TypeError('bug')]).call('getPlayinfo', ext), /bug/);
  }
});

const sites = { xlys: 'https://v.xl01.eu.cc', '4kav': 'https://4k-av.com' };
for (const [id, site] of Object.entries(sites)) {
  const ext = { url: `${site}/tv/1`, id: 2, text: '剧' };
  test(`${id}: HTTP failures cannot become cached lists, tracks or verification loops`, async () => {
    for (const statusCode of [403, 429, 522]) {
      const page = { statusCode, respHeaders: { server: 'cloudflare', 'set-cookie': 'fixture=x' },
        data: statusCode === 403 ? '<title>Attention Required! | Cloudflare</title>' : '' };
      const failure = { reason: 'http', statusCode };
      for (const method of ['getCards', 'getTracks', 'search', 'getPlayinfo']) {
        const { call, requests, browsers } = plugin(id, [page]);
        if (method === 'getPlayinfo') assert.deepEqual(await call(method, ext), { sourceFailure: failure });
        else await assert.rejects(call(method, ext), error =>
          error.sourceFailure?.reason === 'http' && error.sourceFailure.statusCode === statusCode);
        assert.equal(requests.length, 1);
        assert.equal(browsers.length, 0);
      }
    }
    for (const data of ['', '<title>403 Forbidden</title>', '<html>not a detail page</html>']) {
      await assert.rejects(plugin(id, [{ data }]).call('getTracks', ext));
      await assert.rejects(plugin(id, [{ data }]).call('getCards', ext));
    }
    assert.deepEqual(await plugin(id, [{ data: '<p>No results</p>' }]).call('search', ext), { list: [] });
  });

  test(`${id}: cancellation, repeated challenge, network and implementation errors stay distinct`, async () => {
    const challenge = { statusCode: 403, respHeaders: { 'cf-mitigated': 'challenge' } };
    for (const verified of [true, false]) {
      const { call, browsers, requests } = plugin(id, [challenge, challenge], verified);
      assert.deepEqual(await call('getPlayinfo', ext), { sourceFailure: { reason: 'verification' } });
      assert.equal(browsers.length, 1);
      assert.equal(browsers[0].ua, requests[0].headers['User-Agent']);
      assert.equal(requests.length, verified ? 2 : 1);
    }
    const sourceFailure = { reason: 'network' };
    const network = Object.assign(new Error('offline'), { sourceFailure });
    assert.deepEqual(await plugin(id, [network]).call('getPlayinfo', ext), { sourceFailure });
    await assert.rejects(plugin(id, [new TypeError('bug')]).call('getPlayinfo', ext), /bug/);
  });
}

test('4kav: only a real video can use the single-episode fallback after verification', async () => {
  const { call, requests } = plugin('4kav', [
    { statusCode: 403, respHeaders: { 'cf-mitigated': 'challenge' } },
    { data: '<div id="MainContent_videowindow"><video><source src="/1.mp4"></video></div>' },
  ], true);
  const result = await call('getTracks', { url: `${sites['4kav']}/movie/1` });
  assert.equal(result.list[0].tracks[0].name, '播放');
  assert.equal(requests.length, 2);
  const broken = plugin('4kav', [{ data: '<ul id="rtlist"><li>error</li></ul>' }]);
  await assert.rejects(broken.call('getTracks', { url: `${sites['4kav']}/tv/1` }));
});

test('4kav: missing pagination does not erase the last valid page count', async () => {
  const data = '<div id="MainContent_newestlist"><div class="virow"><div class="NTMitem"><div class="title"><a href="/tv/1"><h2>剧</h2></a></div></div></div></div>';
  const { call, requests } = plugin('4kav', [
    { data: data + '<div id="MainContent_header_nav"><span class="page-number">1 / 9</span></div>' },
    { data }, { data },
  ]);
  const { ext } = (await call('getConfig')).tabs[2];
  for (const page of [1, '1', 2]) await call('getCards', { ...ext, page });
  assert.equal(requests[2].url, `${sites['4kav']}/tv/page-8.html`);
});

test('xlys: static config, one filter request, optional cookie, and search cancellation', async () => {
  const { call, requests, browsers } = plugin('xlys', [
    { data: '<div class="movie-card"><a href="/1"></a><div class="card-info"><h4>剧</h4></div></div>' },
    { data: '<div class="xl-code-wrap"></div>' },
  ]);
  const cfg = await call('getConfig');
  assert.equal(requests.length, 0);
  const cards = await call('getCards', cfg.tabs[0].ext);
  assert.equal(cards.list[0].vod_name, '剧');
  assert.equal(requests.length, 1);
  await assert.rejects(call('search', { text: '剧' }), error => error.sourceFailure?.reason === 'verification');
  assert.equal(browsers.length, 1);
  assert.equal(requests.length, 2);
});

test('xlys: series tab uses its own URL and site cookies never reach media headers', async () => {
  const { call, requests } = plugin('xlys', [
    { data: '<div class="movie-card"><a href="/1"></a><div class="card-info"><h4>剧</h4></div></div>',
      respHeaders: { 'set-cookie': 'fixture=yes; Path=/' } },
    { data: 'var pid = 2;' },
    { data: '{"data":{"url3":"https://media.example/2.mp4"}}' },
  ]);
  const config = await call('getConfig');
  await call('getCards', { ...config.tabs.find(tab => tab.name === '剧集').ext, page: 2 });
  assert.equal(requests[0].url, `${sites.xlys}/s/all/2?type=1`);
  const play = await call('getPlayinfo', { url: `${sites.xlys}/play/2` });
  assert.equal(requests[1].headers.Cookie, 'fixture=yes');
  assert.equal(play.headers[0].Cookie, undefined);
});

test('xlys: both form paths preserve the POST and playback contract', async () => {
  const url = 'https://media.example/2.mp4';
  for (const tos of [true, false]) {
    const { call, requests } = plugin('xlys', [
      { data: 'var pid = 2;' }, { data: JSON.stringify({ data: { tos } }) }, { data: JSON.stringify({ url }) },
    ]);
    const result = await call('getPlayinfo', { url: `${sites.xlys}/play/2` });
    assert.deepEqual(result.urls, [url]);
    assert.equal(result.headers[0].Referer, tos ? undefined : `${sites.xlys}/`);
    assert.equal(requests[2].url, `${sites.xlys}/god/2${tos ? '?type=1' : ''}`);
    assert.equal(requests[2].body.verifyCode, tos ? 888 : 666);
  }
});

test('xlys: API errors at either playback step retain the HTTP status', async () => {
  const error = { statusCode: 522 };
  for (const tail of [[error], [{ data: '{"data":{"tos":true}}' }, error]]) {
    const { call } = plugin('xlys', [{ data: 'var pid = 2;' }, ...tail]);
    assert.deepEqual(await call('getPlayinfo', { url: `${sites.xlys}/play/2` }), {
      sourceFailure: { reason: 'http', statusCode: 522 },
    });
  }
});
