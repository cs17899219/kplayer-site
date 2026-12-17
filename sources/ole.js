// Public catalog API; playback metadata is refreshed for each episode.
const CryptoJS = createCryptoJS();
const SITE = 'https://api.olelive.com';
const headers = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36' };
const categories = [[1, '电影'], [2, '电视剧'], [14, '短剧'], [3, '综艺'], [4, '动漫']];

function signature() {
  const stamp = String(Math.floor(Date.now() / 1000));
  const bits = ['', '', '', ''];
  for (const digit of stamp) {
    const binary = digit.charCodeAt(0).toString(2);
    bits[0] += binary.slice(2, 3);
    bits[1] += binary.slice(3, 4);
    bits[2] += binary.slice(4, 5);
    bits[3] += binary.slice(5);
  }
  const parts = bits.map(part => parseInt(part, 2).toString(16).padStart(3, '0'));
  const hash = CryptoJS.MD5(stamp).toString();
  return hash.slice(0, 3) + parts[0] + hash.slice(6, 11) + parts[1] +
    hash.slice(14, 19) + parts[2] + hash.slice(22, 27) + parts[3] + hash.slice(30);
}

function numeric(value) {
  const text = String(value);
  if (!/^\d+$/.test(text)) throw new Error('欧乐: invalid identifier');
  return text;
}

function publicUrl(value) {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: Reject controls in untrusted URLs.
  if (typeof value !== 'string' || /[\s\\\u0000-\u001f\u007f]/.test(value)) throw new Error('欧乐: invalid public URL');
  const match = /^https?:\/\/([^/?#]+)(?:[/?#]|$)/i.exec(value);
  const authority = match && /^([a-z0-9.-]+)(?::(\d{1,5}))?$/i.exec(match[1]);
  if (!authority) throw new Error('欧乐: invalid public URL');
  const host = authority[1].toLowerCase();
  if (host.length > 253 || !host.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)) ||
      !/\.[a-z]{2,63}$/.test(host) || /(?:^|\.)(?:localhost|local|internal|lan|home|test|invalid|example)$/.test(host) ||
      /(?:^|\.)localhost\./.test(host) || /\.(?:localdomain|home\.arpa)$/.test(host) ||
      (authority[2] && (Number(authority[2]) < 1 || Number(authority[2]) > 65535))) throw new Error('欧乐: invalid public URL');
  return value;
}

async function api(path) {
  const response = await $fetch.get(SITE + path + '?_vv=' + signature(), { headers });
  const { statusCode } = response;
  if (statusCode !== 200) {
    const error = new Error('欧乐: HTTP ' + statusCode);
    if (statusCode >= 400 && statusCode <= 599) error.sourceFailure = { reason: 'http', statusCode };
    throw error;
  }
  let body;
  try { body = JSON.parse(response.data); } catch (_) { throw new Error('欧乐: invalid JSON response'); }
  if (!body?.data || ![0, 1, 200].includes(body.code)) throw new Error('欧乐: API rejected request');
  return body.data;
}

function cards(items) {
  if (!Array.isArray(items)) throw new Error('欧乐: missing catalog list');
  if (items.some(item => !item || typeof item !== 'object')) throw new Error('欧乐: invalid catalog entry');
  return items.filter(item => item.vip === false).map(item => {
    const id = numeric(item.id);
    if (typeof item.name !== 'string' || !item.name.trim()) throw new Error('欧乐: missing title');
    const picture = /^https?:\/\//i.test(item.pic || '') ? item.pic : 'https://static.olelive.com/' + String(item.pic || '').replace(/^\/+/, '');
    return { vod_id: id, vod_name: item.name, vod_pic: publicUrl(picture), vod_remarks: item.remarks || '', ext: { id } };
  });
}

async function getConfig() {
  return jsonify({ title: '歐樂影視', site: SITE, tabs: categories.map(([id, name]) => ({ name, ext: { id } })) });
}

function filters(id) {
  const genres = {
    1: [101, '动作 喜剧 爱情 科幻 恐怖 剧情 战争 动画 悬疑 惊悚 纪录 奇幻 犯罪'],
    2: [201, '欧美剧 国产剧 港台剧 日韩剧'],
    3: [301, '家庭 音乐 曲艺 搞笑 真人秀'],
    4: [401, '日本 国产 欧美'],
    14: [1209, '言情 都市 甜宠 逆袭 玄幻 仙侠 穿越 重生 王妃 总裁 离婚 其他'],
  };
  const [start, names] = genres[id];
  const areas = '大陆 香港 台湾 美国 韩国 日本 印度 英国 法国 加拿大 西班牙 俄罗斯 意大利 泰国 新加坡 马来西亚 其它'.split(' ');
  if (id === 1 || id === 14) areas.push('德国');
  const all = { n: '全部', v: '0' };
  const year = new Date().getFullYear();
  const years = Array.from({ length: year - 1999 }, (_, i) => String(year - i));
  return [
    { key: 'cateId', name: '分类', value: [all, ...names.split(' ').map((n, i) => ({ n, v: String(start + i) }))] },
    { key: 'area', name: '地区', value: [all, ...areas.map(n => ({ n, v: n }))] },
    { key: 'year', name: '年份', value: [all, ...years.map(n => ({ n, v: n }))] },
    { key: 'by', name: '排序', value: [
      { n: '最新', v: 'update' }, { n: '添加时间', v: 'desc' }, { n: '最热', v: 'hot' }, { n: '评分', v: 'score' },
    ] },
  ];
}

async function getCards(extStr) {
  const ext = argsify(extStr);
  const id = Number(numeric(ext.id));
  if (!categories.some(category => category[0] === id)) throw new Error('欧乐: unknown category');
  const page = numeric(ext.page === undefined ? 1 : ext.page);
  if (Number(page) < 1) throw new Error('欧乐: invalid page');
  const filter = filters(id);
  const [genre, area, year, order] = filter.map(({ key, value }) => {
    const selected = String(ext.filters?.[key] || value[0].v);
    if (!value.some(item => item.v === selected)) throw new Error('欧乐: invalid filter');
    return encodeURIComponent(selected);
  });
  const data = await api(`/v1/pub/vod/list/true/3/0/${area}/${id}/${genre}/${year}/${order}/${page}/48`);
  return jsonify({ list: cards(data.list), filter });
}

async function detail(id) {
  const data = await api('/v1/pub/vod/detail/' + numeric(id) + '/true');
  if (data.vip === true) throw new Error('欧乐: subscription required');
  if (!Array.isArray(data.urls) || !data.urls.length) throw new Error('欧乐: no available episodes');
  if (data.urls.some(item => !item || typeof item !== 'object')) throw new Error('欧乐: invalid episode entry');
  return data;
}

async function getTracks(extStr) {
  const id = numeric(argsify(extStr).id);
  const data = await detail(id);
  const tracks = data.urls.map((item, index) => ({ item, index })).filter(({ item }) => item.vip !== true).map(({ item, index }) => {
    if (typeof item.title !== 'string' || !item.title.trim()) throw new Error('欧乐: missing episode title');
    publicUrl(item.url);
    return { name: item.title, ext: { id, index, title: item.title, url: SITE + '/v1/pub/vod/detail/' + id + '/true#episode-' + index } };
  });
  if (!tracks.length) throw new Error('欧乐: no free episodes');
  return jsonify({ list: [{ title: '播放列表', tracks }] });
}

async function getPlayinfo(extStr) {
  const ext = argsify(extStr);
  if (!Number.isInteger(ext.index) || ext.index < 0) throw new Error('欧乐: invalid episode');
  let data;
  try {
    data = await detail(ext.id);
  } catch (error) {
    if (error.sourceFailure) return jsonify({ sourceFailure: error.sourceFailure });
    throw error;
  }
  const item = data.urls[ext.index];
  if (!item || item.vip === true) throw new Error('欧乐: episode unavailable');
  if (typeof ext.title !== 'string' || item.title !== ext.title) throw new Error('欧乐: episode order changed; refresh tracks');
  return jsonify({ urls: [publicUrl(item.url)] });
}

async function search(extStr) {
  const ext = argsify(extStr);
  if (typeof ext.text !== 'string' || !ext.text.trim()) throw new Error('欧乐: missing search text');
  const page = numeric(ext.page === undefined ? 1 : ext.page);
  if (Number(page) < 1) throw new Error('欧乐: invalid page');
  const data = await api('/v1/pub/index/search/' + encodeURIComponent(ext.text) + '/vod/0/' + page + '/48');
  if (!Array.isArray(data.data)) throw new Error('欧乐: missing search groups');
  const group = data.data.find(item => item.type === 'vod');
  if (!group) throw new Error('欧乐: missing video search group');
  return jsonify({ list: cards(group.list) });
}
