import assert from 'node:assert/strict';
import test from 'node:test';
import { checkSource, loadPlugin } from './live.js';

const site = 'https://www.novipnoad.net';
const category = `${site}/tv/western/`;
const detail = `${site}/tv/western/fixture/`;
const item = `<div class="video-item"><div class="item-thumbnail"><a href="/tv/western/fixture/" title="【美剧】人生"><img data-original="/poster.jpg"></a></div>
  <h3><a href="/tv/western/fixture/">人生</a></h3><span class="remarks">更新至2集</span></div>`;
const listing = `<div class="video-listing-content">${item}</div>`;
const results = `<div class="search-listing-content">${item.replace(/<h3>.*<\/h3>/, '')}</div>`;
const button = (name, value) => `<button class="multilink-btn" data-vid="${value}">${name}</button>`;
const dynamic = `<script>window.playInfo={vid:"first"}; throw Error('not executable')</script>
  <div class="item-content"><iframe src="https://player.novipnoad.net/"></iframe></div>
  ${button('第1集', 'first')}${button('第2集', 'second')}`;

function plugin(pages, verified = false) {
  const requests = [], browsers = [];
  const call = loadPlugin('novipnoad', { async get(url, { headers }) {
    requests.push({ url, ua: headers['User-Agent'] });
    const page = pages.shift();
    assert.ok(page, 'unexpected request');
    if (page instanceof Error) throw page;
    return { statusCode: 200, finalUrl: url, data: '', ...(typeof page === 'string' ? { data: page } : page) };
  } }, async (url, ua, options) => {
    browsers.push({ url, ua, selector: options.autoCloseSelector });
    return verified;
  });
  return { call, requests, browsers };
}

test('NO视频: list and search retain the same detail identity; opaque buttons take precedence over default player', async () => {
  const { call, requests } = plugin([listing, dynamic, dynamic, results]);
  const config = await call('getConfig');
  const tab = config.tabs.find(t => t.name === '欧美剧');
  const { list: [card] } = await call('getCards', { ...tab.ext, page: 2 });
  assert.equal(requests[0].url, `${category}page/2/`);
  assert.equal(card.ext.url, detail);
  assert.equal(card.vod_name, '人生');
  assert.equal(card.vod_pic, `${site}/poster.jpg`);
  const { list: [{ tracks }] } = await call('getTracks', card.ext);
  assert.deepEqual(tracks.map(t => t.name), ['第1集', '第2集']);
  assert.doesNotMatch(JSON.stringify(tracks), /first|second|player\.novipnoad/);
  assert.deepEqual(await call('getPlayinfo', tracks[1].ext), { sourceFailure: { reason: 'unavailable' } });
  assert.equal((await call('search', { text: '人生 &+', page: 1 })).list[0].vod_id, card.vod_id);
  assert.deepEqual(requests.slice(1).map(r => r.url), [detail, detail, `${site}/page/1/?s=${encodeURIComponent('人生 &+')}`]);
});

test('NO视频: explicit media only; match the chosen episode after reordering and host refresh', async () => {
  const a = button('01', '/one.mp4');
  const b = button('02', '/two.m3u8');
  const { call } = plugin([a + b, b + a, a, button('02', 'https://other.invalid/two.mp4')]);
  const second = (await call('getTracks', { url: detail })).list[0].tracks[1].ext;
  const url = second.url.replace('#', '?_kplayer_refresh=123#');
  const play = await call('getPlayinfo', { url });
  assert.deepEqual(play.urls, [`${site}/two.m3u8`]);
  assert.equal(play.headers[0].Referer, detail);
  for (let i = 0; i < 2; i++) assert.equal((await call('getPlayinfo', second)).sourceFailure.reason, 'unavailable');
});

test('NO视频: a player frame alone is not a track; a single explicit video can be refreshed', async () => {
  const frame = '<div class="item-content"><iframe src="https://player.novipnoad.net/"></iframe></div>';
  const video = '<div class="item-content"><video><source src="/film.mp4"></video></div>';
  const { call } = plugin([frame, video, video, frame]);
  await assert.rejects(call('getTracks', { url: detail }), e => e.sourceFailure?.reason === 'unavailable');
  const track = (await call('getTracks', { url: detail })).list[0].tracks[0];
  assert.deepEqual((await call('getPlayinfo', track.ext)).urls, [`${site}/film.mp4`]);
  assert.equal((await call('getPlayinfo', track.ext)).sourceFailure.reason, 'unavailable');
});

test('NO视频: a browser-only second episode cannot pass the online checker', async () => {
  const pages = [listing, dynamic, dynamic];
  const result = await checkSource('novipnoad', async () => new Response(pages.shift()));
  assert.equal(result.status, 'UNAVAILABLE');
  assert.match(result.detail, /各线集数=2.*getPlayinfo/);
  assert.equal(pages.length, 0);
});

test('NO视频: confirmation requires one fresh same-UA GET, not DOM from openSafari', async () => {
  const challenge = { statusCode: 403, respHeaders: { 'cf-mitigated': 'challenge' }, data: listing };
  for (const verified of [true, false]) {
    const { call, requests, browsers } = plugin([challenge, challenge], verified);
    await assert.rejects(call('getCards', { url: category }), e => e.sourceFailure?.reason === 'verification');
    assert.equal(requests.length, verified ? 2 : 1);
    assert.deepEqual(browsers, [{ url: category, ua: requests[0].ua, selector: '.video-listing-content .video-item' }]);
  }
  const { call, requests } = plugin([challenge, listing], true);
  assert.equal((await call('getCards', { url: category })).list.length, 1);
  assert.deepEqual(requests[0], requests[1]);
});

test('NO视频: no retry for plain refusal or rate limit; network and implementation errors stay distinct', async () => {
  const ext = { url: `${detail}#episode=2` };
  for (const statusCode of [403, 429, 522]) {
    const { call, browsers } = plugin([{ statusCode, respHeaders: statusCode === 403 ? {} : { 'cf-mitigated': 'challenge' } }]);
    assert.deepEqual(await call('getPlayinfo', ext), { sourceFailure: { reason: 'http', statusCode } });
    assert.equal(browsers.length, 0);
  }
  const sourceFailure = { reason: 'network' };
  assert.deepEqual(await plugin([Object.assign(new Error('network'), { sourceFailure })]).call('getPlayinfo', ext), { sourceFailure });
  await assert.rejects(plugin([new TypeError('bug')]).call('getPlayinfo', ext), /bug/);
});

test('NO视频: reject external or ambiguous details, and never cache an unrecognized page as empty', async () => {
  const { call, requests } = plugin([listing.replaceAll('/tv/western/fixture/', '//example.invalid/'),
    button('1', 'a') + button('1', 'b'), '<html></html>', '<html></html>', '<div class="no-results"></div>']);
  for (const url of ['https://www.novipnoad.net.other.invalid/page', `${site}/a/../b`, `${site}/post?x=1`, `${site}/a\u0000b`, `${site}/a\\b`, 'javascript:alert(1)']) {
    await assert.rejects(call('getTracks', { url }));
  }
  await assert.rejects(call('getCards', { url: detail }));
  assert.equal(requests.length, 0);
  await assert.rejects(call('getCards', { url: category }), /列表/);
  await assert.rejects(call('getTracks', { url: detail }), /不明确/);
  await assert.rejects(call('getTracks', { url: detail }), /选集/);
  await assert.rejects(call('search', { text: '空' }), /列表/);
  assert.deepEqual(await call('search', { text: '空' }), { list: [] });
});
