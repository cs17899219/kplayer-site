import assert from 'node:assert/strict';
import test from 'node:test';
import { loadPlugin } from './live.js';

const site = 'https://www.kuaikaw.cn';
const next = props => `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: props } })}</script>`;
const book = { bookId: '123', bookName: '乡路', totalChapterNum: 3, coverWap: 'https://seoali.zqkanshu.com/cover.jpg' };
const chapters = [
  { chapterId: '11', chapterName: '第一集', isCharge: 0 },
  { chapterId: 12, chapterName: '第二集', isCharge: '0' },
  { chapterId: '13', chapterName: '第三集', isCharge: 1 },
];
function plugin(id, respond) {
  const request = async (method, url, data, options) => ({ statusCode: 200, finalUrl: url, data: await respond(method, url, data, options) });
  return loadPlugin(id, {
    get: (url, options) => request('GET', url, undefined, options),
    post: (url, data, options) => request('POST', url, data, options),
  });
}

test('kuaikaw preserves combined categories and uses real pagination routes', async () => {
  const urls = [];
  const call = plugin('kuaikaw', (_, url) => {
    urls.push(url);
    return next({ typeThreeList: [{ name: '全部', typeThreeIds: [0] }, { name: '萌宝', typeThreeIds: [589, 1175] }],
      page: url.endsWith('/2') ? 2 : 1, bookList: [book] });
  });
  const config = await call('getConfig');
  assert.deepEqual(config.tabs[1].ext, { id: '589-1175' });
  const result = await call('getCards', { id: '0' });
  assert.equal(result.list[0].ext.url, site + '/drama/123');
  assert.equal(result.list[0].vod_pic, book.coverWap);
  await call('getCards', { ...config.tabs[1].ext, page: 2 });
  assert.deepEqual(urls, [site + '/browse', site + '/browse', site + '/browse/589-1175/2']);
});

test('kuaikaw groups public chapters only and refetches the selected numeric chapter', async () => {
  const urls = [];
  const call = plugin('kuaikaw', (_, url) => {
    urls.push(url);
    return next({ chapterList: [...chapters, chapters[0]].map(ch => ({ ...ch,
      chapterVideoVo: { mp4: 'https://dzzt-video.cbread.cn/fresh.mp4' } })) });
  });
  const result = await call('getTracks', { id: '123', url: site + '/drama/123' });
  assert.equal(result.list[0].tracks.length, 2);
  assert.deepEqual(result.list[0].tracks[1].ext, { url: site + '/episode/123/12' });
  const play = await call('getPlayinfo', result.list[0].tracks[1].ext);
  assert.deepEqual(play.urls, ['https://dzzt-video.cbread.cn/fresh.mp4']);
  assert.deepEqual(urls, [site + '/drama/123', site + '/episode/123/12']);
  await assert.rejects(call('getPlayinfo', { url: site + '/episode/123/13' }), /公开免费/);
});

test('kuaikaw search uses the public search mode, pname and requested page', async () => {
  const call = plugin('kuaikaw', (method, url, data, options) => {
    assert.equal(method, 'POST');
    assert.equal(url, site + '/seo/video/6007');
    assert.deepEqual(JSON.parse(data), { sourceType: 1, keyword: '乡', index: 2 });
    assert.equal(options.headers.pname, 'www.kuaikaw.cn');
    assert.ok(options.headers.tmpid);
    assert.equal(options.headers.Cookie, undefined);
    return JSON.stringify({ retCode: 0, data: { bookList: [book] } });
  });
  assert.equal((await call('search', { text: '乡', page: 2 })).list[0].vod_name, '乡路');
});

test('kuaikaw rejects invalid data, hostile URLs, paid-only details and search failures', async () => {
  const blocked = loadPlugin('kuaikaw', { get: async () => ({ statusCode: 429, data: 'limited' }) });
  await assert.rejects(blocked('getConfig'), /HTTP 429/);
  const broken = plugin('kuaikaw', () => '<html>changed</html>');
  await assert.rejects(broken('getConfig'), /缺少站点页面数据/);
  let requests = 0;
  const call = plugin('kuaikaw', () => { requests++; return next({ chapterList: [chapters[2]] }); });
  for (const url of ['https://127.0.0.1/drama/123', site + '@evil.example/drama/123', site + '/drama/124', site + '/drama/123?x']) {
    await assert.rejects(call('getTracks', { id: '123', url }));
  }
  assert.equal(requests, 0);
  await assert.rejects(call('getTracks', { id: '123' }), /没有公开免费章节/);
  const media = plugin('kuaikaw', () => next({ chapterList: [{ ...chapters[0], chapterVideoVo: { mp4: 'https://127.0.0.1/private.mp4' } }] }));
  await assert.rejects(media('getPlayinfo', { url: site + '/episode/123/11' }), /媒体地址/);
  const search = plugin('kuaikaw', () => JSON.stringify({ retCode: 5 }));
  await assert.rejects(search('search', { text: '乡' }), /搜索失败/);
  const wrongPage = plugin('kuaikaw', () => next({ page: 1, bookList: [book] }));
  await assert.rejects(wrongPage('getCards', { id: '0', page: 2 }), /分页/);
});

const pp = 'https://www.ppnix.com';
const ppCards = `<div class="lists-content"></div><dl><dt>类型:</dt><dd><a>全部</a><a>剧情</a></dd></dl>
  <a class="thumbnail" href="/cn/tv/123.html"><img class="thumb" alt="聊斋" src="/poster.jpg"></a>
  <a class="thumbnail" href="/cn/movie/456.html"><img class="thumb" alt="电影" src="/poster.jpg"></a>
  <a class="thumbnail" href="https://evil.example/cn/tv/999.html"><img class="thumb" alt="恶意"></a>`;

test('ppnix keeps category URLs, filters and pagination without movie-first probing', async () => {
  const urls = [];
  const call = plugin('ppnix', (_, url) => { urls.push(url); return url.endsWith('/123.html') ? "<script>m3u8=['1','2','2']</script>" : ppCards; });
  assert.equal((await call('getConfig')).tabs.length, 2);
  const result = await call('getCards', { id: 'tv', page: 2, filters: { type: '剧情' } });
  assert.equal(result.list.length, 2);
  assert.deepEqual(result.filter[0].value, [{ n: '全部', v: '' }, { n: '剧情', v: '剧情' }]);
  assert.equal(result.list[1].ext.url, pp + '/cn/movie/456.html');
  const tracks = (await call('getTracks', result.list[0].ext)).list[0].tracks;
  assert.equal(tracks.length, 2);
  assert.equal(tracks[1].ext.url, pp + '/info/m3u8/123/2.m3u8');
  assert.deepEqual((await call('getPlayinfo', tracks[1].ext)).urls, [pp + '/info/m3u8/123/2.m3u8']);
  await call('search', { text: '聊斋', page: 2 });
  assert.deepEqual(urls, [pp + '/cn/tv/%E5%89%A7%E6%83%85---1-.html', pp + '/cn/tv/123.html', pp + '/cn/search/%E8%81%8A%E6%96%8B-1-.html']);
});

test('ppnix rejects HTTP failures, malformed arrays and foreign request/playback URLs', async () => {
  const blocked = loadPlugin('ppnix', { get: async () => ({ statusCode: 429, data: 'limited' }) });
  await assert.rejects(blocked('getCards', { id: 'tv' }), /HTTP 429/);
  const broken = plugin('ppnix', () => '<script>m3u8=[1,2]</script>');
  await assert.rejects(broken('getTracks', { url: pp + '/cn/tv/123.html' }), /Invalid PPnix episodes/);
  const absent = plugin('ppnix', () => '<html>changed</html>');
  await assert.rejects(absent('getTracks', { url: pp + '/cn/tv/123.html' }), /unavailable/);
  await assert.rejects(absent('getCards', { id: 'tv' }), /structure unavailable/);
  await assert.rejects(absent('search', { text: '聊斋' }), /structure unavailable/);
  const empty = plugin('ppnix', () => '<div class="lists-content"></div>');
  assert.deepEqual((await empty('search', { text: '不存在' })).list, []);
  const call = loadPlugin('ppnix', { get: async () => { assert.fail('invalid input must not request'); } });
  for (const url of ['https://127.0.0.1/cn/tv/123.html', pp + '@evil.example/cn/tv/123.html', pp + '/cn/tv/123.html?x']) {
    await assert.rejects(call('getTracks', { url }));
  }
  await assert.rejects(call('getPlayinfo', { url: 'https://evil.example/a.m3u8' }));
  await assert.rejects(call('getCards', { id: '../search' }));
  await assert.rejects(call('getCards', { id: 'tv', page: 0 }));
});
