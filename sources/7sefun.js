const cheerio = createCheerio();
const CryptoJS = createCryptoJS();
const SITE = 'https://www.7sefun.top';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const HEADERS = { 'User-Agent': UA, Referer: SITE + '/' };
const TABS = [
    { name: 'TV番劇', ext: { id: '1' } },
    { name: '国漫', ext: { id: '5' } },
    { name: '剧场电影', ext: { id: '2' } },
    { name: '特摄剧', ext: { id: '4' } },
];

function siteUrl(value, pattern) {
    const path = String(value || '').replace(/^https:\/\/www\.7sefun\.top(?=\/)/, '');
    if (!pattern.test(path) || /[\s\\#]/.test(path)) throw new Error('七色番：站内地址无效');
    return SITE + path;
}

function publicUrl(value) {
    const url = String(value || '').replace(/^\/\//, 'https://');
    // Require a public DNS name, not credentials, IP literals or a local hostname.
    const match = /^https?:\/\/((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})(?::(\d{1,5}))?(?:[/?][^\s\\]*)?$/i.exec(url);
    if (!match || /\.(?:local|localhost|internal|lan|localdomain|home|home\.arpa|test|invalid)$/i.test(match[1]) ||
        (match[2] && (+match[2] < 1 || +match[2] > 65535))) {
        throw new Error('七色番：媒体或图片地址无效');
    }
    return url;
}

async function page(url) {
    const response = await $fetch.get(url, { headers: HEADERS });
    if (response.statusCode < 200 || response.statusCode >= 300) {
        const error = new Error('七色番：HTTP ' + response.statusCode);
        const statusCode = response.statusCode;
        if (statusCode >= 400 && statusCode <= 599) error.sourceFailure = { reason: 'http', statusCode };
        throw error;
    }
    const html = String(response.data || '');
    if (!html.trim()) throw new Error('七色番：响应为空');
    if (/__cdn_pow|browser verification required|安全验证|请输入验证码|<title>Just a moment/i.test(html)) {
        throw Object.assign(new Error('七色番：需要人工验证'), { sourceFailure: { reason: 'verification' } });
    }
    return html;
}

function pageNumber(value) {
    const n = Number(value === undefined ? 1 : value);
    if (!Number.isSafeInteger(n) || n < 1) throw new Error('七色番：页码无效');
    return n;
}

async function getConfig() {
    return jsonify({ title: '七色番動漫', site: SITE, tabs: TABS });
}

function cards($) {
    const list = [];
    $('div.video').each((_, el) => {
        const item = $(el);
        const href = item.find('a.video-wrapper').attr('href');
        const name = item.find('.video-name').text().trim() || item.find('img.videoimg').attr('alt');
        if (!href || !name) throw new Error('七色番：卡片结构已改变');
        const url = siteUrl(href, /^\/voddetail\/\d+\.html$/);
        const pic = item.find('img.videoimg').attr('data-src') || item.find('img.videoimg').attr('src');
        list.push({
            vod_id: url.slice(SITE.length), vod_name: name,
            vod_pic: pic ? publicUrl(pic.startsWith('/') && !pic.startsWith('//') ? SITE + pic : pic) : '',
            vod_remarks: item.find('.video-view, .video-time').text().trim(), ext: { url },
        });
    });
    if (!list.length && !($('.videos').length === 1 && $('.videos').children().length === 0)) {
        throw new Error('七色番：未识别列表页面');
    }
    return list;
}

function filters($) {
    const result = [];
    const keys = [['类型', 'type'], ['地区', 'area'], ['语言', 'lang'], ['年代', 'year'], ['字母', 'letter']];
    $('.filter-focus .filter-list, .view-filter').each((_, el) => {
        const item = $(el);
        const label = item.find('b').first().text();
        const key = label.includes('排序') ? 'order' : keys.find(pair => label.includes(pair[0]))?.[1];
        if (!key) return;
        const value = [];
        item.find(key === 'order' ? 'a.order' : 'ul li a').each((_, a) => {
            const name = $(a).text().trim();
            const token = ($(a).attr('href') || '').replace('/vodshow/', '').split('-')[2];
            value.push({ n: name || '全部', v: key === 'order' ? token || '' : name === '全部' ? '' : name });
        });
        result.push({ key, name: label.replace(/[：:]/g, '').trim(), value });
    });
    return result;
}

async function getCards(extStr) {
    const ext = argsify(extStr);
    if (!TABS.some(tab => tab.ext.id === String(ext.id))) throw new Error('七色番：分类无效');
    const f = ext.filters || {};
    const enc = value => value ? encodeURIComponent(value) : '';
    const path = [String(ext.id), enc(f.area), enc(f.order || 'time'), enc(f.type), enc(f.lang), enc(f.letter), '', '', String(pageNumber(ext.page)), '', '', enc(f.year)].join('-');
    const $ = cheerio.load(await page(SITE + '/vodshow/' + path + '.html'));
    return jsonify({ list: cards($), filter: filters($) });
}

async function getTracks(extStr) {
    const ext = argsify(extStr);
    const $ = cheerio.load(await page(siteUrl(ext.url, /^\/voddetail\/\d+\.html$/)));
    const titles = $('.chat-stream .chat-header.anim').map((_, el) => $(el).find('.chat-stream-bfq').text().trim()).get();
    const list = [];
    $('.vod-play-list-container').each((i, el) => {
        const tracks = [];
        const seen = new Set();
        $(el).find('a').each((_, a) => {
            const name = $(a).text().trim();
            const url = siteUrl($(a).attr('href'), /^\/vodplay\/\d+-\d+-\d+\.html$/);
            if (!name) throw new Error('七色番：集名为空');
            if (!seen.has(url)) tracks.push({ name, ext: { url } });
            seen.add(url);
        });
        if (!titles[i] || !tracks.length) throw new Error('七色番：线路或选集结构已改变');
        list.push({ title: titles[i], tracks });
    });
    if (!list.length) throw new Error('七色番：没有解析到选集');
    // 两线进度可能不同，只关联同片同集号、集名也一致的备选。
    if (list.length === 2) {
        const other = new Map(list[1].tracks.map(track => [track.name, track]));
        for (const track of list[0].tracks) {
            const alt = other.get(track.name);
            if (alt && sameEpisode(track.ext.url, alt.ext.url)) {
                track.ext.alternate = alt.ext.url;
                alt.ext.alternate = track.ext.url;
            }
        }
    }
    return jsonify({ list });
}

function sameEpisode(a, b) {
    const key = url => url.replace(/-\d+-/, '-');
    return a !== b && key(a) === key(b);
}

async function resolveMedia(url) {
    const html = await page(url);
    const match = html.match(/\bvar\s+player_aaaa\s*=\s*(\{[^\n]+?\})\s*;?\s*<\/script>/);
    if (!match) throw new Error('七色番：缺少播放器数据');
    const player = JSON.parse(match[1]);
    let value = player.url;
    if (Number(player.encrypt) === 2) value = decodeURIComponent(CryptoJS.enc.Utf8.stringify(CryptoJS.enc.Base64.parse(value)));
    else if (Number(player.encrypt) === 1) value = decodeURIComponent(value);
    else if (Number(player.encrypt) !== 0) throw new Error('七色番：未知播放器编码');
    if (typeof value !== 'string' || !value || !/^[a-zA-Z0-9_]+$/.test(player.from)) throw new Error('七色番：播放器数据无效');
    let media;
    if (/^https?:\/\/.+\.(?:m3u8|mp4|flv)(?:[?#]|$)/i.test(value)) {
        media = publicUrl(value);
    } else {
        const id = url.match(/\/vodplay\/(\d+)-/)[1];
        const index = await page(SITE + '/addons/dp/player/index.php?key=0&id=' + id + '&uid=0&from=' + encodeURIComponent(player.from) + '&url=' + encodeURIComponent(value));
        const redirect = index.match(/window\.location\.href\s*=\s*("(?:[^"\\]|\\.)*")\s*;/);
        if (!redirect) throw new Error('七色番：播放器跳转结构已改变');
        const target = siteUrl(JSON.parse(redirect[1]), /^\/addons\/dp\/player\/(?:art|dp)\.php\?[^#\s]*$/);
        const body = await page(target);
        // Read only the JSON string field, never evaluate the site's JavaScript object.
        const config = body.match(/\bvar\s+config\s*=\s*\{[\s\S]*?["']url["']\s*:\s*("(?:[^"\\]|\\.)*")/);
        if (!config && /<title>[^<]*解析失败/.test(body)) return null;
        if (!config) throw new Error('七色番：缺少媒体地址');
        media = publicUrl(JSON.parse(config[1]));
    }
    return media;
}

async function getPlayinfo(extStr) {
    const ext = argsify(extStr);
    const path = /^\/vodplay\/\d+-\d+-\d+\.html$/;
    const url = siteUrl(ext.url, path);
    try {
        let media = await resolveMedia(url);
        if (!media && ext.alternate) {
            const alt = siteUrl(ext.alternate, path);
            if (!sameEpisode(url, alt)) throw new Error('七色番：备选集不匹配');
            media = await resolveMedia(alt);
        }
        if (!media) return jsonify({ sourceFailure: { reason: 'unavailable' } });
        return jsonify({ urls: [media], headers: [{ 'User-Agent': UA, Referer: SITE + '/' }] });
    } catch (error) {
        if (error.sourceFailure) return jsonify({ sourceFailure: error.sourceFailure });
        throw error;
    }
}

async function search(extStr) {
    const ext = argsify(extStr);
    const text = String(ext.text || '').trim();
    if (!text) throw new Error('七色番：搜索词为空');
    const $ = cheerio.load(await page(SITE + '/vodsearch/' + encodeURIComponent(text) + '----------' + pageNumber(ext.page) + '---.html'));
    return jsonify({ list: cards($) });
}
