const SITE = 'https://shdy3.com';
const PLAYER = 'https://hhjx.hhplayer.com';
const UA = 'Mozilla/5.0 (Linux; Android 11; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/90.0.4430.91 Mobile Safari/537.36';
const cheerio = createCheerio();
const tabs = [['電影', 1], ['電視劇', 2], ['動漫', 4]].map(([name, id]) => ({ name, ext: { id } }));

function positive(value = 1) {
    if (!/^[1-9]\d*$/.test(String(value))) throw new Error('燒火：无效页码');
    return String(value);
}

function checked(response) {
    const { statusCode, data } = response;
    if (statusCode !== 200) {
        const error = new Error('燒火：HTTP ' + statusCode);
        if (statusCode >= 400 && statusCode <= 599) error.sourceFailure = { reason: 'http', statusCode };
        throw error;
    }
    if (typeof data !== 'string' || !data.trim()) throw new Error('燒火：空响应');
    return data;
}

async function page(path) {
    const response = await $fetch.get(SITE + path, { headers: { 'User-Agent': UA } });
    return cheerio.load(checked(response));
}

function sitePath(url, pattern) {
    const path = String(url || '').replace(/^https:\/\/shdy3\.com/, '');
    if (!pattern.test(path)) throw new Error('燒火：页面地址无效');
    return path;
}

function cards($) {
    // 无匹配时下方还有「今日热播」，不能当作搜索结果。
    const grid = $('ul.v_list').first();
    if (!grid.length) throw new Error('燒火：缺少影片列表');
    const list = [];
    grid.find('div.v_img').each((_, el) => {
        const link = $(el).find('a').first();
        const path = sitePath(link.attr('href'), /^\/movie\/\d+\.html$/);
        const name = (link.attr('title') || '').trim();
        if (!name) throw new Error('燒火：缺少标题');
        const img = link.find('img');
        const pic = (img.attr('data-original') || img.attr('src') || '').replace(/^http:/, 'https:');
        list.push({
            vod_id: path, vod_name: name, vod_remarks: $(el).find('.v_note').text().trim(),
            vod_pic: /^https:\/\/(?:[\w-]+\.)+(?:qpic\.cn|baidu\.com|ykimg\.com|bdstatic\.com|alicdn\.com|gtimg\.cn)\/[^\s\\]+$/i.test(pic) ? pic : '',
            ext: { url: SITE + path },
        });
    });
    if (!list.length && !/未找到|暂无/.test($.root().text())) throw new Error('燒火：无法识别影片列表');
    return jsonify({ list });
}

async function getConfig() {
    return jsonify({ title: '燒火電影', site: SITE, tabs });
}

async function getCards(extStr) {
    const { id, page: number } = argsify(extStr);
    if (!tabs.some(tab => tab.ext.id === id)) throw new Error('燒火：未知分类');
    return cards(await page('/list/' + id + '-' + positive(number) + '.html'));
}

async function search(extStr) {
    const { text, page: number } = argsify(extStr);
    if (typeof text !== 'string' || !text.trim()) throw new Error('燒火：缺少搜索词');
    const keyword = encodeURIComponent(text.trim());
    const n = positive(number);
    return cards(await page(n === '1' ? '/s----------.html?wd=' + keyword : '/s-' + keyword + '---------' + n + '.html'));
}

async function getTracks(extStr) {
    const path = sitePath(argsify(extStr).url, /^\/movie\/\d+\.html$/);
    const $ = await page(path);
    const titles = $('ul.from_list li');
    const list = [];
    $('#play_link li').each((i, line) => {
        const tracks = [];
        const seen = new Set();
        $(line).find('a').each((_, a) => {
            const path = sitePath($(a).attr('href'), /^\/play\/\d+-\d+-\d+\.html$/);
            const name = $(a).text().trim();
            if (!name) throw new Error('燒火：集名为空');
            if (!seen.has(path)) tracks.push({ name, ext: { url: SITE + path } });
            seen.add(path);
        });
        const order = t => Number(t.ext.url.match(/-(\d+)\.html$/)[1]);
        tracks.sort((a, b) => order(a) - order(b));
        if (tracks.length) list.push({ title: titles.eq(i).text().trim() || '线路' + (i + 1), tracks });
    });
    if (!list.length && $('body').text().includes('暂无播放源')) throw new Error('燒火：本站暂无此片播放源');
    if (!list.length) throw new Error('燒火：缺少选集');
    return jsonify({ list });
}

async function getPlayinfo(extStr) {
    const path = sitePath(argsify(extStr).url, /^\/play\/\d+-\d+-\d+\.html$/);
    try {
        const $ = await page(path);
        const src = $('iframe').first().attr('src') || '';
        const frame = /^https:\/\/hhjx\.hhplayer\.com\/\?url=([a-f\d]+)$/i.exec(src);
        if (!frame) throw new Error('燒火：播放器地址无效');
        const html = checked(await $fetch.get(src, { headers: { 'User-Agent': UA, Referer: SITE + '/' } }));
        const match = html.match(/\b__HHJX_BOOTSTRAP__\s*=\s*(\{[^;]*\})\s*;/);
        if (!match) throw new Error('燒火：缺少播放器数据');
        const { url, key, t } = JSON.parse(match[1]);
        if (url !== frame[1] || !key || t == null) throw new Error('燒火：播放器参数无效');
        const body = JSON.stringify({ url, key, t, client_fallback: false });
        const result = JSON.parse(checked(await $fetch.post(PLAYER + '/api/parse', body, {
            headers: { 'User-Agent': UA, Referer: src, 'Content-Type': 'application/json' },
        })));
        const media = String(result.url || '').replace(/^http:\/\/hhjx\.hhplayer\.com\//, PLAYER + '/');
        // 电影和剧集使用不同的 CDN；只接受公开域名的直链或已核实的无扩展名线路。
        const host = /^https:\/\/((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})\/[^\s\\]+$/i.exec(media)?.[1];
        const direct = /^https:\/\/[^/]+\/[^?#]+\.(?:m3u8|mp4)(?:\?[^#]*)?$/i.test(media);
        if (result.code !== 200 || !host || /\.(?:local|localhost|internal|lan|home|home\.arpa|localdomain|test|invalid)$/i.test(host) ||
            (!direct && !/^(?:hhjx\.hhplayer\.com|[\w-]+\.gtimg\.com|lf\d+-csp-sign\.bytetos\.com)$/i.test(host))) {
            throw new Error('燒火：无法解析媒体地址');
        }
        return jsonify({ urls: [media], headers: { 'User-Agent': UA, Referer: PLAYER + '/' } });
    } catch (error) {
        if (error.sourceFailure) return jsonify({ sourceFailure: error.sourceFailure });
        throw error;
    }
}
