// npm run check [-- libvio]。只运行已审阅的本地脚本；node:vm 不是安全沙箱。
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import vm from 'node:vm';
import * as cheerio from 'cheerio';
import CryptoJS from 'crypto-js';
import { readLocal } from './subscription.js';
import { openWebKit } from './webkit.js';

// 订阅决定检查哪些源；这里只定义各站的样本选择和允许访问的 HTTPS 主机。
export const profiles = {
  novipnoad: { tab: '欧美剧', query: '人生', hosts: ['www.novipnoad.net'] },
  xlys: { tab: '剧集', query: '狂飙', hosts: ['v.xl01.eu.cc'], metadata: true },
  libvio: { tab: '剧集', query: '狂飙', hosts: ['www.libvio.to'], metadata: true },
  ai: { tab: '日番', query: '学生', hosts: ['m3u8.girigirilove.com'], metadata: true },
  duboku: { tab: '连续剧', query: '狂飙', hosts: ['www.dbku.tv'] },
  agedm: { tab: '最近更新', query: '火影', hosts: ['api.agedm.io', 'm3u8.wuzhoupai.com:8443'] },
  '4kav': { tab: '電視劇', query: '狂飙', hosts: ['4k-av.com', 'www.4k-av.com'] },
  ole: { tab: '电视剧', query: '爱情', hosts: ['api.olelive.com'] },
  jpyy: { tab: '电视剧', query: '爱情', hosts: ['www.jpyy5.com'] },
  saohuo: { tab: '電視劇', query: '狂飙', hosts: ['shdy3.com', 'hhjx.hhplayer.com'] },
  iyftv: { tab: '电视', query: '爱情', hosts: ['www.iyf.tv', 'm10.iyf.tv', 'rankv21.iyf.tv'] },
  jianpian: { tab: '電視劇', query: '狂飙', hosts: ['api.ztcgi.com'] },
  '7sefun': { tab: 'TV番劇', query: '魔女', hosts: ['www.7sefun.top'] },
  ppnix: { tab: '電視劇', query: '聊斋', hosts: ['www.ppnix.com'] },
  kuaikaw: { tab: '全部', query: '乡', hosts: ['www.kuaikaw.cn'] },
};

function httpIssue(status) {
  return status === 429 ? 'RATE_LIMIT' : `HTTP ${status}`;
}

function makeFetch({ hosts }, state, request) {
  async function send(method, url, body, options) {
    const target = new URL(url);
    assert.ok(target.protocol === 'https:' && !target.username && !target.password &&
      hosts.includes(target.host), '请求地址不在本站巡检范围');
    const headers = new Headers(options?.headers);
    if (!headers.has('accept')) headers.set('accept', '*/*');
    if (!headers.has('accept-language')) {
      headers.set('accept-language', 'zh-CN,zh;q=0.9,zh-TW;q=0.8,en-US;q=0.7,ja-JP;q=0.6');
    }
    if (body != null && typeof body !== 'string') body = new URLSearchParams(body);
    let response;
    let data;
    if (request === fetch) await sleep(1200);
    const sendRequest = state.browser && target.origin === state.browserOrigin
      ? state.browser.request : request;
    const signal = AbortSignal.timeout(25000);
    try {
      response = await sendRequest(target, { method, headers, body, redirect: 'manual', signal });
      data = await response.text();
    } catch (error) {
      state.issue = signal.aborted || error?.name === 'TimeoutError' ||
        /^(?:ETIMEDOUT|UND_ERR_\w+_TIMEOUT)$/.test(error?.cause?.code) ? 'TIMEOUT' : 'NETWORK';
      throw Object.assign(new Error('网络失败或超时'), { sourceFailure: { reason: 'network' } });
    }

    // 保留 HTTP 状态给插件处理；插件也可能吞掉错误、返回空列表。
    const statusCode = response.status;
    state.issue = response.ok ? null : httpIssue(statusCode);
    if (statusCode !== 429 && statusCode !== 522 && (response.headers.get('cf-mitigated') === 'challenge' ||
      /__cdn_pow|browser verification required|正在验证您的浏览器|xl-code-wrap/i.test(data) ||
      (/<title>Just a moment/i.test(data) && data.includes('/cdn-cgi/challenge-platform/')))) {
      state.issue = 'CHALLENGE';
      state.challengeOrigin = target.origin;
      state.challengeUA = headers.get('user-agent');
    }
    const respHeaders = normalizeHeaders(response.headers);
    return { data, statusCode, finalUrl: response.url || target.href, headers: respHeaders, respHeaders };
  }
  return {
    get: (url, opts) => send('GET', url, undefined, opts),
    post: (url, data, opts) => opts === undefined
      ? send('POST', url, data?.data || undefined, data)
      : send('POST', url, data, opts),
  };
}

function normalizeHeaders(headers) {
  const raw = {};
  headers.forEach((v, k) => {
    raw[k] = raw[k] ? `${raw[k]},${v}` : v;
  });
  // 多条 Set-Cookie 在宿主中合并为字符串。
  const sc = headers.getSetCookie?.() ?? [];
  if (sc.length) raw['set-cookie'] = sc.join(',');
  const result = {};
  for (const [k, v] of Object.entries(raw)) {
    result[k] = v;
    const pascal = k
      .split('-')
      .map((p) => (p ? p[0].toUpperCase() + p.slice(1) : p))
      .join('-');
    if (pascal !== k) result[pascal] = v;
  }
  return result;
}

function select(input, selector) {
  return typeof input === 'string' ? cheerio.load(input)(selector) : input.find(selector);
}

export function loadPlugin(id, $fetch, openSafari) {
  const cache = new Map();
  const ctx = vm.createContext({
    setTimeout,
    createCheerio: () => cheerio,
    createCryptoJS: () => CryptoJS,
    $fetch,
    $html: {
      elements(input, sel) {
        const matches = select(input, sel);
        return Array.from(matches, (_, i) => matches.eq(i));
      },
      attr: (input, sel, key) => select(input, sel).attr(key) ?? '',
      text: (input, sel) => select(input, sel).text().trim(),
    },
    $cache: {
      get: key => cache.get(key) ?? null,
      set: (key, value) => cache.set(key, String(value)),
    },
    $print() {},
    $utils: { openSafari },
    argsify: JSON.parse,
    jsonify: JSON.stringify,
  });
  const file = `${id}.js`;
  vm.runInContext(readLocal(file).toString(), ctx, { filename: file, timeout: 2000 });
  return async (method, ext = {}) => JSON.parse(await ctx[method](JSON.stringify(ext)));
}

function isUrl(value) {
  return typeof value === 'string' && /^https?:\/\/[^\s/]+/i.test(value) && URL.canParse(value);
}

function publishedMultiple(card) {
  // 总集数可能大于已更新集数，不能仅凭 metadata.episodeCount 判定漏集。
  const match = String(card.vod_remarks).match(/(?:更新至?|全|第)\s*(?:第\s*)?(\d+)\s*[集话話期]/);
  return Number(match?.[1]) > 1;
}

async function findSeries(call, cards) {
  const candidates = [...cards].sort((a, b) => publishedMultiple(b) - publishedMultiple(a));
  for (const card of candidates.slice(0, 4)) {
    const { list, metadata } = await call('getTracks', card.ext);
    const groups = list.filter(g => g.tracks.length && !g.tracks[0].pan);
    if (!groups.length && list.some(g => g.tracks[0]?.pan)) continue;
    for (const { title, tracks } of groups) {
      assert.ok(title?.trim() && tracks.every(t => t.name?.trim() && isUrl(t.ext?.url)), '线路名、集名或选集地址无效');
      assert.ok(new Set(tracks.map(t => t.ext.url)).size === tracks.length, '同一线路出现重复选集地址');
    }
    const group = groups.find(g => g.tracks.length > 1);
    if (group) return { groups, group, metadata, card };
    assert.ok(!publishedMultiple(card), '列表已更新多集，详情却不足两集');
  }
}

export async function checkSource(id, request = fetch, openBrowser = request === fetch ? openWebKit : null) {
  const state = { step: 'load' };
  const steps = [];
  try {
    const profile = profiles[id];
    assert.ok(profile?.hosts, '缺少巡检样本配置');
    async function openSafari(url, ua, { autoCloseSelector } = {}) {
      // 只接受本次受阻请求的同源验证；无选择器的人工验证码留给 App。
      if (state.issue !== 'CHALLENGE' || state.browserOrigin || !openBrowser ||
          !ua || ua !== state.challengeUA || typeof autoCloseSelector !== 'string' ||
          !autoCloseSelector.trim() || autoCloseSelector.length > 512) return false;
      const target = new URL(url);
      if (target.username || target.password || target.origin !== state.challengeOrigin) return false;
      state.browserOrigin = target.origin;
      try {
        state.browser = await openBrowser(target.href, ua, autoCloseSelector);
      } catch (error) {
        if (error?.statusCode) state.issue = httpIssue(error.statusCode);
        if (error?.name === 'TimeoutError') state.issue = 'TIMEOUT';
        return false;
      }
      if (state.browser) steps.push('WebKit=已验证');
      return Boolean(state.browser);
    }
    const invoke = loadPlugin(id, makeFetch(profile, state, request), openSafari);
    async function call(method, ext) {
      state.step = method;
      const result = await invoke(method, ext);
      if (result.sourceFailure?.reason === 'verification') state.issue ??= 'CHALLENGE';
      if (result.sourceFailure?.reason === 'unavailable') state.issue = 'UNAVAILABLE';
      if (state.issue) throw new Error();
      return result;
    }
    const cfg = await call('getConfig');
    const tab = cfg.tabs.find(t => t.name === profile.tab);
    assert.ok(cfg.title && tab?.ext, '缺少名称或剧集分类');
    steps.push(`分类=${cfg.tabs.length}`);

    const cards = await call('getCards', { ...tab.ext, page: 1 });
    assert.ok(cards.list?.length && cards.list[0].vod_name?.trim(), '列表为空或缺失标题');
    steps.push(`列表=${cards.list.length}`);

    const found = await findSeries(call, cards.list);
    if (!found) {
      state.issue = 'INCONCLUSIVE';
      assert.fail('未找到可验证的多集样本');
    }
    const { groups, group, metadata, card } = found;
    steps.push(`各线集数=${groups.map(g => g.tracks.length).join('/')}`);
    if (profile.metadata) {
      const { year, genres, episodeCount } = metadata ?? {};
      assert.ok(Array.isArray(genres) && genres.every(g => g.trim()) &&
        (!year || (Number.isInteger(year) && year >= 1900 && year < 2100)) &&
        Number.isInteger(episodeCount) && episodeCount >= 0 &&
        (year || genres.length || episodeCount), '元数据缺失或无效');
      steps.push(`年份=${year || '?'} 类型数=${genres.length} 总集数=${episodeCount || '?'}`);
    }
    if (cfg.capabilities?.cardMetadata) {
      const fresh = await call('getCard', card.ext);
      assert.ok((fresh.id ?? fresh.vod_id) === card.vod_id && isUrl(fresh.pic ?? fresh.vod_pic) &&
        !fresh.list && !fresh.tracks && !fresh.groups, '卡片身份或海报异常');
      steps.push('getCard=OK');
    }

    const play = await call('getPlayinfo', group.tracks[1].ext);
    assert.ok(isUrl(play.urls?.[0]), '第 2 个选集未解析出有效播放地址');
    steps.push('播放地址=OK');

    const search = await call('search', { text: profile.query, page: 1 });
    assert.ok(search.list?.some(c => c.vod_name?.includes(profile.query)), '搜索无匹配结果');
    steps.push(`搜索=${search.list.length}`);
    return { status: 'PASS', detail: steps.join(' ') };
  } catch (error) {
    // 不回显远端正文、插件异常或带签名的播放地址。
    const reason = error instanceof assert.AssertionError ? error.message : '执行未完成';
    steps.push(`${state.step}: ${reason}`);
    return { status: state.issue || 'FAIL', detail: steps.join(' ') };
  } finally {
    state.browser?.close();
  }
}
