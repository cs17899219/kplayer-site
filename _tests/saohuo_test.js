import assert from 'node:assert/strict';
import test from 'node:test';
import { loadPlugin } from './live.js';

const site = 'https://shdy3.com';
const player = 'https://hhjx.hhplayer.com';
const entry = { url: site + '/play/12-1-2.html' };
const card = '<ul class="v_list"><li><div class="v_img"><a href="/movie/12.html" title="剧"><img src="http://img.qpic.cn/a.jpg"></a></div></li></ul>';
const frame = '<iframe src="' + player + '/?url=abcd"></iframe>';
const boot = '<script>window.__HHJX_BOOTSTRAP__={"key":"test","t":1,"url":"abcd"};</script>';
const ok = data => ({ statusCode: 200, data });

test('saohuo: browse, sort and deduplicate episodes, parse player as data, omit recommendations', async () => {
  const responses = [
    card,
    '<ul class="from_list"><li>线路1</li></ul><ul id="play_link"><li>' +
      '<a href="/play/12-1-2.html">2</a><a href="/play/12-1-1.html">1</a><a href="/play/12-1-1.html">1</a></li></ul>',
    frame, boot,
    '<ul class="v_list"><li>未找到</li></ul>' + card, card,
  ];
  const requests = [];
  const call = loadPlugin('saohuo', {
    get: async url => { requests.push(url); return ok(responses.shift()); },
    post: async (url, body, { headers }) => {
      assert.equal(url, player + '/api/parse');
      assert.equal(headers.Referer, player + '/?url=abcd');
      assert.deepEqual(JSON.parse(body), { url: 'abcd', t: 1, key: 'test', client_fallback: false });
      return ok(JSON.stringify({ code: 200, url: 'http://hhjx.hhplayer.com/2.m3u8' }));
    },
  });
  const tab = (await call('getConfig')).tabs[1];
  const result = await call('getCards', tab.ext);
  assert.equal(requests[0], site + '/list/2-1.html');
  assert.equal(result.list[0].vod_pic, 'https://img.qpic.cn/a.jpg');
  const tracks = (await call('getTracks', result.list[0].ext)).list[0].tracks;
  assert.deepEqual(tracks.map(t => t.name), ['1', '2']);
  assert.deepEqual(tracks[1].ext, entry);
  const play = await call('getPlayinfo', tracks[1].ext);
  assert.deepEqual(play.urls, [player + '/2.m3u8']);
  assert.equal(play.headers.Referer, player + '/');
  assert.deepEqual((await call('search', { text: '无' })).list, []);
  assert.equal((await call('search', { text: '剧', page: 2 })).list[0].vod_name, '剧');
  assert.equal(requests.at(-1), site + '/s-%E5%89%A7---------2.html');
});

test('saohuo: reject foreign frames, malformed player data, and unsafe media; preserve HTTP failures', async () => {
  for (const movie of ['https://lf9-csp-sign.bytetos.com/id', 'https://media.example.org/1.mp4',
    'https://cdn.example.org/part/episode.m3u8?quality=hd']) {
    const queue = [frame, boot, JSON.stringify({ code: 200, url: movie })];
    const next = async () => ok(queue.shift());
    assert.deepEqual((await loadPlugin('saohuo', { get: next, post: next })('getPlayinfo', entry)).urls, [movie]);
  }
  for (const pages of [
    [frame.replace('hhjx.hhplayer.com', 'other.invalid')],
    [frame, boot.replace('abcd', 'def0')],
    [frame, boot.replace('"test"', 'run()')],
    ...['https://hhjx.hhplayer.com@other.org/a.mp4', 'https://127.0.0.1/a.mp4', 'https://home.lan/a.m3u8',
      'https://media.example.org/view?file=a.m3u8'].map(url => [frame, boot, JSON.stringify({ code: 200, url })]),
  ]) {
    const respond = async () => ok(pages.shift());
    await assert.rejects(loadPlugin('saohuo', { get: respond, post: respond })('getPlayinfo', entry));
    assert.equal(pages.length, 0);
  }
  const absent = loadPlugin('saohuo', { get: async () => ok('<p>暂无播放源</p>') });
  await assert.rejects(absent('getTracks', { url: site + '/movie/12.html' }), /暂无此片播放源/);
  const call = loadPlugin('saohuo', { get: async () => ({ statusCode: 522, data: '' }) });
  await assert.rejects(call('getTracks', { url: 'https://other.invalid/movie/12.html' }), /无效/);
  assert.deepEqual(await call('getPlayinfo', entry), { sourceFailure: { reason: 'http', statusCode: 522 } });
});
