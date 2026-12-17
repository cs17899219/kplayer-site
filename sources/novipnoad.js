// 候选源：仅解析 HTML 中明确提供的数据。浏览器专属播放器不是媒体地址。
const SITE = 'https://www.novipnoad.net';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1';
const HEADERS = { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' };
const cheerio = createCheerio();
const tabs = [
    ['欧美剧', 'tv/western'], ['电影', 'movie'], ['动画', 'anime'], ['综艺', 'shows'],
    ['日剧', 'tv/japan'], ['韩剧', 'tv/korea'], ['台剧', 'tv/taiwan'],
    ['泰剧', 'tv/thailand'], ['港剧', 'tv/hongkong'], ['土耳其剧', 'tv/turkey'],
].map(([name, path]) => ({ name, ext: { url: `${SITE}/${path}/` } }));

async function getConfig() {
    return jsonify({ title: 'NO视频', site: SITE, tabs });
}

function challenge(response) {
    if (response.statusCode === 429 || response.statusCode === 522) return false;
    return response.respHeaders?.['cf-mitigated'] === 'challenge' ||
        (/<title>\s*Just a moment/i.test(response.data) && response.data.includes('/cdn-cgi/challenge-platform/'));
}

async function page(url, selector) {
    const send = () => $fetch.get(url, { headers: HEADERS });
    let response = await send();
    if (challenge(response)) {
        // openSafari 只返回布尔值。必须由同一 UA 的 $fetch 重新取得页面。
        if (await $utils.openSafari(url, UA, { autoCloseSelector: selector })) response = await send();
        if (challenge(response)) {
            throw Object.assign(new Error('NO视频需要浏览器验证'), { sourceFailure: { reason: 'verification' } });
        }
    }
    const { data, statusCode, finalUrl } = response;
    if (statusCode >= 400 && statusCode <= 599) {
        throw Object.assign(new Error(`NO视频 HTTP ${statusCode}`), { sourceFailure: { reason: 'http', statusCode } });
    }
    if (statusCode !== 200 || !data.trim() || (finalUrl && !finalUrl.startsWith(`${SITE}/`))) {
        throw new Error('NO视频页面不可用');
    }
    return cheerio.load(data);
}

function absolute(link) {
    if (typeof link !== 'string' || /[\s\p{Cc}\\]/u.test(link)) return '';
    if (link.startsWith('//')) return `https:${link}`;
    return link.startsWith('/') ? SITE + link : link;
}

function detailUrl(link) {
    const url = absolute(link);
    if (!url.startsWith(`${SITE}/`)) return '';
    const path = url.slice(SITE.length);
    if (path === '/' || /[?#]|\/{2}|(?:^|\/)\.{1,2}(?:\/|$)|%(?:2e|2f|5c)/i.test(path)) return '';
    return url;
}

function cards($, section, allowEmpty) {
    const list = [];
    const seen = new Set();
    const items = $(`${section} .video-item`);
    items.each((_, node) => {
        const item = $(node);
        const heading = item.find('h3 a').first();
        const thumb = item.find('.item-thumbnail a').first();
        const url = detailUrl(heading.attr('href')) || detailUrl(thumb.attr('href'));
        const title = (heading.attr('title') || thumb.attr('title') || heading.text()).replace(/^【[^】]*】/, '').trim();
        if (!url || !title || seen.has(url)) return;
        seen.add(url);
        const image = item.find('img').first();
        const pic = absolute(image.attr('data-original') || image.attr('data-src') || image.attr('src'));
        list.push({
            vod_id: url.slice(SITE.length), vod_name: title,
            vod_pic: /^https:\/\/[\w.-]+\//i.test(pic) ? pic : '',
            vod_remarks: item.find('span.remarks').text().trim(), ext: { url },
        });
    });
    if (!list.length && (items.length || (!$(section).length && !$('.no-results').length) || !allowEmpty)) {
        throw new Error('NO视频未识别列表结构');
    }
    return jsonify({ list });
}

function number(value = 1) {
    const n = Number(value);
    if (!Number.isSafeInteger(n) || n < 1) throw new Error('NO视频页码无效');
    return n;
}

async function getCards(extStr) {
    const ext = argsify(extStr);
    if (!tabs.some(tab => tab.ext.url === ext.url)) throw new Error('NO视频分类无效');
    const n = number(ext.page);
    const url = ext.url + (n > 1 ? `page/${n}/` : '');
    return cards(await page(url, '.video-listing-content .video-item'), '.video-listing-content', n > 1);
}

async function search(extStr) {
    const ext = argsify(extStr);
    const text = (ext.text || '').trim();
    if (!text) return jsonify({ list: [] });
    const url = `${SITE}/page/${number(ext.page)}/?s=${encodeURIComponent(text)}`;
    return cards(await page(url, '.search-listing-content, .no-results'), '.search-listing-content', true);
}

function mediaUrl(value) {
    const url = absolute(value);
    return /^https:\/\/(?:[a-z0-9-]+\.)*novipnoad\.net\/[^?#]+\.(?:mp4|m3u8)(?:\?[^#]*)?$/i.test(url) ? url : '';
}

async function episodes(url) {
    if (!url || detailUrl(url) !== url) throw new Error('NO视频详情地址无效');
    const $ = await page(url, '.multilink-btn[data-vid], .item-content video, .item-content iframe');
    const entries = new Map();
    const buttons = $('.multilink-btn');
    buttons.each((_, node) => {
        const button = $(node);
        const name = button.text().trim();
        const value = button.attr('data-vid')?.trim();
        if (!name || !value || (entries.has(name) && entries.get(name) !== value)) {
            throw new Error('NO视频选集不明确');
        }
        entries.set(name, value);
    });
    if (!buttons.length) {
        const video = $('.item-content video');
        const media = mediaUrl(video.attr('src') || video.find('source').attr('src'));
        if (video.length === 1 && media) entries.set('播放', media);
        else if ($('.item-content iframe, .item-content video').length) {
            throw Object.assign(new Error('NO视频未提供直接播放地址'), { sourceFailure: { reason: 'unavailable' } });
        }
    }
    if (!entries.size) throw new Error('NO视频未识别选集');
    return entries;
}

async function getTracks(extStr) {
    const { url } = argsify(extStr);
    const entries = await episodes(url);
    // 持久化选集名而非临时媒体参数。片段仅用于本地标识，不作为站点请求发送。
    const tracks = Array.from(entries.keys(), name => ({ name, ext: { url: `${url}#episode=${encodeURIComponent(name)}` } }));
    return jsonify({ list: [{ title: '默认', tracks }] });
}

async function getPlayinfo(extStr) {
    const { url } = argsify(extStr);
    // 播放器刷新时可能在片段前追加 _kplayer_refresh。
    const match = /^([^?#]+)(?:\?_kplayer_refresh=\d+)?#episode=([^#]+)$/.exec(url);
    if (!match) throw new Error('NO视频选集地址无效');
    const name = decodeURIComponent(match[2]);
    try {
        const entries = await episodes(match[1]);
        // 不运行站方脚本，不把 vid、iframe 或默认播放器误作用户选择的第二集。
        const media = mediaUrl(entries.get(name));
        if (!media) return jsonify({ sourceFailure: { reason: 'unavailable' } });
        return jsonify({ urls: [media], headers: [{ 'User-Agent': UA, Referer: match[1] }] });
    } catch (error) {
        if (error.sourceFailure) return jsonify({ sourceFailure: error.sourceFailure });
        throw error;
    }
}
