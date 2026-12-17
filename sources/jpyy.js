const SITE = 'https://www.jpyy5.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const tabs = ['电影', '电视剧', '综艺', '动漫'].map((name, i) => ({ name, ext: { id: i + 1 } }));
const cheerio = createCheerio();
const crypto = createCryptoJS();
const filters = {};
let webConfig;

function positive(value) {
    const n = Number(value);
    if (!Number.isSafeInteger(n) || n < 1 || !/^\d+$/.test(String(value))) throw new Error('金牌：编号或页码无效');
    return n;
}

async function get(path, headers = {}) {
    const response = await $fetch.get(SITE + path, { headers: { 'User-Agent': UA, Referer: SITE + '/', ...headers } });
    if (response.statusCode !== 200) {
        const error = new Error('金牌：HTTP ' + response.statusCode);
        if (response.statusCode >= 400 && response.statusCode <= 599) {
            error.sourceFailure = { reason: 'http', statusCode: response.statusCode };
        }
        throw error;
    }
    if (response.finalUrl && !response.finalUrl.startsWith(SITE + '/')) throw new Error('金牌：意外跳转');
    if (typeof response.data !== 'string' || !response.data.trim()) throw new Error('金牌：响应为空');
    return response.data;
}

async function category(id) {
    if (!tabs.some(t => t.ext.id === id)) throw new Error('金牌：分类无效');
    if (filters[id]) return filters[id];
    const path = '/vod/show/id/' + id;
    const $ = cheerio.load(await get(path));
    if (!webConfig) {
        // 只读本站公开网页的匿名请求配置，绝不加载或执行远端代码。
        const src = $('script[src^="/_next/static/chunks/5055-"]').first().attr('src');
        if (!/^\/_next\/static\/chunks\/5055-[0-9a-f]+\.js$/.test(src)) throw new Error('金牌：站点配置入口已变化');
        const data = await get(src);
        const config = data.match(/\bsignKey:"([a-zA-Z0-9]{32})"/);
        if (!config || !data.includes('/anonymous/v2/video/episode/url')) throw new Error('金牌：匿名接口配置无效');
        webConfig = config[1];
    }
    const fields = { type: '类型', class: '题材', area: '地区', year: '年份', lang: '语言' };
    const result = [];
    for (const [key, name] of Object.entries(fields)) {
        const prefix = path + '/' + key + '/';
        const value = [{ n: '全部', v: '' }];
        $('a[href^="' + prefix + '"]').each((_, el) => {
            const v = decodeURIComponent($(el).attr('href').slice(prefix.length));
            const n = $(el).text().trim();
            if (n && v && !/[/?#&]/.test(v) && !value.some(item => item.v === v)) value.push({ n, v });
        });
        if (value.length > 1) result.push({ key, name, value });
    }
    result.push({ key: 'sort', name: '排序', value: [
        { n: '最新', v: '2' }, { n: '人气', v: '3' }, { n: '评分', v: '4' },
    ] });
    filters[id] = result;
    return result;
}

async function api(path, params) {
    if (!webConfig) await category(2);
    const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== '');
    const query = entries.map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
    const plain = entries.map(([k, v]) => k + '=' + v).join('&');
    const t = String(Date.now());
    const digest = crypto.MD5(plain + '&key=' + webConfig + '&t=' + t).toString();
    const body = await get('/api/mw-movie/anonymous/' + path + '?' + query, {
        'client-type': '1', t, sign: crypto.SHA1(digest).toString(),
    });
    let result;
    try { result = JSON.parse(body); } catch (_) { throw new Error('金牌：不是有效的 JSON'); }
    if (result?.code !== 200 || !result.data) throw new Error('金牌：匿名接口请求失败');
    return result.data;
}

function cards({ list }) {
    if (!Array.isArray(list)) throw new Error('金牌：缺少列表');
    const out = [];
    for (const item of list) {
        const id = positive(item.vodId);
        const name = item.vodName;
        if (typeof name !== 'string' || !name.trim()) throw new Error('金牌：缺少标题');
        if (name.includes('预告')) continue;
        const pic = item.vodPic;
        out.push({
            vod_id: String(id), vod_name: name, vod_remarks: item.vodRemarks || item.vodVersion || '',
            vod_pic: typeof pic === 'string' && /^https:\/\/obs\.3688baihuo\.com\/[^\s\\]+$/.test(pic) ? pic : '',
            ext: { id },
        });
    }
    return out;
}

async function getConfig() {
    return jsonify({ title: '金牌影院', site: SITE, tabs });
}

async function getCards(extStr) {
    const { id, page = 1, filters: f = {} } = argsify(extStr);
    const pageNum = positive(page);
    const filter = await category(id);
    const data = await api('video/list', {
        area: f.area, filterStatus: 1, lang: f.lang, pageNum, pageSize: 30, sort: f.sort || '2',
        sortBy: 1, type: f.type, type1: id, v_class: f.class, year: f.year,
    });
    return jsonify({ list: cards(data), filter });
}

async function getTracks(extStr) {
    const id = positive(argsify(extStr).id);
    const data = await api('video/detail', { id });
    if (Number(data.vodId) !== id || !Array.isArray(data.episodeList) || !data.episodeList.length) {
        throw new Error('金牌：未取得该片选集');
    }
    const seen = new Set();
    const tracks = data.episodeList.map(item => {
        const nid = positive(item.nid);
        if (seen.has(nid) || typeof item.name !== 'string' || !item.name.trim()) throw new Error('金牌：选集数据无效');
        seen.add(nid);
        return { name: item.name, ext: { url: SITE + '/vod/play/' + id + '/sid/' + nid } };
    });
    return jsonify({ list: [{ title: '正片', tracks }] });
}

async function getPlayinfo(extStr) {
    const ref = /^https:\/\/www\.jpyy5\.com\/vod\/play\/(\d+)\/sid\/(\d+)$/.exec(argsify(extStr).url);
    if (!ref) throw new Error('金牌：选集地址无效');
    try {
        const { list } = await api('v2/video/episode/url', { id: positive(ref[1]), nid: positive(ref[2]) });
        if (!Array.isArray(list)) throw new Error('金牌：播放数据无效');
        const urls = list.filter(item => item.needLogin === false).map(item => {
            if (typeof item.url !== 'string' || !/^https:\/\/ppvod\d+\.(?:kqgfbs|zyxsuntech)\.com\/[^\s\\?#]+\.m3u8(?:\?[^\s\\#]*)?$/i.test(item.url)) {
                throw new Error('金牌：媒体地址无效');
            }
            return item.url;
        });
        if (!urls.length) return jsonify({ sourceFailure: { reason: 'unavailable' } });
        return jsonify({ urls, headers: { 'User-Agent': UA, Referer: SITE + '/' } });
    } catch (error) {
        if (error.sourceFailure) return jsonify({ sourceFailure: error.sourceFailure });
        throw error;
    }
}

async function search(extStr) {
    const { text, page = 1 } = argsify(extStr);
    if (typeof text !== 'string' || !text.trim()) throw new Error('金牌：缺少搜索词');
    const data = await api('video/searchByWordPageable', {
        keyword: text.trim(), pageNum: positive(page), pageSize: 12, type: false,
    });
    return jsonify({ list: cards(data) });
}
