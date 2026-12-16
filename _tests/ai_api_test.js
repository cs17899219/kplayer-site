import assert from 'node:assert/strict';
import vm from 'node:vm';
import * as cheerio from 'cheerio';
import { readLocal } from './subscription.js';

const calls = [];
const detail = {
  vod_id: 27203, vod_name: '学生会 &amp; 测试', vod_pic: 'upload/fresh.webp',
  vod_year: '2026', vod_class: '日常, 喜剧', vod_play_from: 'cht$$$chs',
  vod_play_url: '01$https://cdn.example/one.m3u8?token=a$b#02$https://cdn.example/two.m3u8$$$01$https://cdn.example/simplified.m3u8',
};
let response;
const ctx = vm.createContext({
  createCheerio: () => cheerio,
  argsify: JSON.parse,
  jsonify: JSON.stringify,
  $print: () => {},
  $fetch: { get: async (url, options) => {
    calls.push({ url: new URL(url), options });
    if (response instanceof Error) throw response;
    if (response) return response;
    return { statusCode: 200, data: JSON.stringify({ code: 1, info: url.includes('get_detail') ? detail : {
      rows: [{ vod_id: 27203, vod_name: 'A &amp; B <测试> &lt;番剧&gt;', vod_pic: 'upload/cover.webp', vod_remarks: '更新 &#50; 集' }], total: 21,
    } }) };
  } },
});
vm.runInContext(readLocal('ai.js').toString(), ctx, { filename: 'ai.js' });
const call = async (method, ext) => JSON.parse(await ctx[method](JSON.stringify(ext)));
const config = await call('getConfig');
assert.equal(config.capabilities.cardMetadata, true);
const metadata = await call('getCard', { vodId: 27203 });
assert.equal(metadata.vod_id, '/bangumi/27203/');
assert.equal(metadata.vod_pic, 'https://jpg.girigirilove.net/upload/fresh.webp');
assert.equal(metadata.vod_name, '学生会 & 测试');
assert.equal(metadata.list, undefined);
const savedGroups = detail.vod_play_from;
detail.vod_play_from = 42;
assert.equal((await call('getCard', { vodId: 27203 })).vod_id, '/bangumi/27203/');
detail.vod_play_from = savedGroups;
for (const [i, type] of [2, 3, 21].entries()) {
  const result = await call('getCards', { ...config.tabs[i].ext, page: 2 });
  assert.equal(result.list.length, 1);
  assert.equal(result.list[0].vod_id, '/bangumi/27203/');
  assert.equal(result.list[0].vod_name, 'A & B <测试> <番剧>');
  assert.equal(result.list[0].vod_remarks, '更新 2 集');
  assert.equal(result.list[0].vod_pic, 'https://jpg.girigirilove.net/upload/cover.webp');
  assert.equal(calls.at(-1).url.searchParams.get('type_id'), String(type));
  assert.equal(calls.at(-1).url.searchParams.get('offset'), '20');
}
await call('getCards', { url: 'https://ani.girigirilove.com/show/2--------{page}---/', page: 1 });
assert.equal(calls.at(-1).url.searchParams.get('type_id'), '2');
await call('search', { text: '火影 & A+B#中文', page: 3 });
assert.equal(calls.at(-1).url.searchParams.get('vod_name'), '火影 & A+B#中文');
assert.equal(calls.at(-1).url.searchParams.get('offset'), '40');
assert.equal(calls.at(-1).url.hash, '');
const tracks = await call('getTracks', { url: 'https://bgm.girigirilove.com/bangumi/27203/' });
assert.deepEqual(tracks.list.map(group => group.title), ['繁体', '简体']);
assert.deepEqual(tracks.metadata, { year: 2026, genres: ['日常', '喜剧'], episodeCount: 2 });
assert.equal(tracks.list[0].tracks[0].mediaUrl, undefined);
assert.deepEqual(tracks.card, metadata);
const playback = await call('getPlayinfo', tracks.list[0].tracks[0].ext);
assert.equal(playback.urls[0], 'https://cdn.example/one.m3u8?token=a$b');
assert.equal(playback.headers.Referer, `${config.site}/`);
const legacy = await call('getPlayinfo', { url: 'https://bgm.girigirilove.com/Girigiri/27203-2-1/' });
assert.equal(legacy.urls[0], 'https://cdn.example/simplified.m3u8');
await assert.rejects(call('getPlayinfo', { vodId: 27203, sourceIndex: -1, episodeIndex: 0 }), /Invalid GiriGiri episode/);
await assert.rejects(call('getTracks', { url: 'https://other.example/no-id' }), /Invalid GiriGiri/);
detail.vod_play_url = '01$javascript:alert(1)';
await assert.rejects(call('getPlayinfo', { vodId: 27203, sourceIndex: 0, episodeIndex: 0 }), /no playable URL/);
response = { statusCode: 503, data: '<html>unavailable</html>' };
await assert.rejects(call('search', { text: 'test' }), /HTTP 503/);
assert.deepEqual(await call('getPlayinfo', { vodId: 27203, sourceIndex: 0, episodeIndex: 0 }), { sourceFailure: { reason: 'http', statusCode: 503 } });
response = Object.assign(new Error('network unavailable'), { sourceFailure: { reason: 'network' } });
assert.deepEqual(await call('getPlayinfo', { vodId: 27203, sourceIndex: 0, episodeIndex: 0 }), { sourceFailure: { reason: 'network' } });
response = new Error('unexpected implementation error');
await assert.rejects(call('getPlayinfo', { vodId: 27203, sourceIndex: 0, episodeIndex: 0 }), /unexpected implementation error/);
response = { statusCode: 200, data: '{"code":0,"msg":"failure"}' };
await assert.rejects(call('search', { text: 'test' }), /API failed/);
response = { statusCode: 200, data: '<html>SPA shell</html>' };
await assert.rejects(call('search', { text: 'test' }), /JSON|Unexpected token/);
await assert.rejects(call('getPlayinfo', { vodId: 27203, sourceIndex: 0, episodeIndex: 0 }), /JSON|Unexpected token/);
response = { statusCode: 200, data: { code: 1, info: { rows: [] } } };
assert.deepEqual(await call('search', { text: 'no match' }), { list: [] });
console.log('PASS: GiriGiri API categories, pagination, search, legacy links, tracks, fresh playback, headers and errors');
