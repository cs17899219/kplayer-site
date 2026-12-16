const CryptoJS = createCryptoJS();
const cheerio = createCheerio();

const appConfig = {
    ver: 1,
    title: '雪落影视',
    // xlys.me
    site: 'https://v.xl01.eu.cc',
    tabs: [
        {
            name: '分類',
            ext: {
                type: 'filter',
                url: '/s/all',
            },
        },
        {
            name: '电影',
            ext: {
                url: '/s/all/1?type=0',
            },
        },
        {
            name: '剧集',
            ext: {
                url: '/s/all/1?type=1',
            },
        },
        {
            name: '美剧',
            ext: {
                url: '/s/meiju/1',
            },
        },
        {
            name: '韩剧',
            ext: {
                url: '/s/hanju/1',
            },
        },
        {
            name: '港台剧',
            ext: {
                url: '/s/gangtaiju/1',
            },
        },
        {
            name: '动画',
            ext: {
                url: '/s/donghua/1?type=1',
            },
        },
    ],
};
const filter = [];

const UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const siteRoot = `${appConfig.site}/`;
const headers = {
    Referer: siteRoot,
    Origin: appConfig.site,
    'User-Agent': UA,
    // 页面类 GET 发浏览器导航式 Accept（模拟 Safari）；JSON API 不走此头
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
};

async function getConfig() {
    return jsonify(appConfig)
}

let sessionCookie = '';

function isChallenge({ statusCode, respHeaders, data }) {
    if (statusCode === 429 || statusCode === 522) return false;
    return respHeaders?.['cf-mitigated'] === 'challenge' || data.includes('xl-code-wrap');
}

async function fetchData(url, requestHeaders = headers, body) {
    const sameSite = url.startsWith(siteRoot);
    const options = { headers: sameSite && sessionCookie
        ? { ...requestHeaders, Cookie: sessionCookie }
        : requestHeaders };
    const send = () => body === undefined
        ? $fetch.get(url, options)
        : $fetch.post(url, body, options);
    let response = await send();
    if (isChallenge(response)) {
        const verified = url.startsWith(`${appConfig.site}/search/`) && response.data.includes('xl-code-wrap')
            ? await $utils.openSafari(url, UA)
            : await $utils.openSafari(`${appConfig.site}/s/all/1`, UA, { autoCloseSelector: '.movie-card' });
        if (verified) response = await send();
        if (isChallenge(response)) {
            const error = new Error('xlys browser verification failed');
            error.sourceFailure = { reason: 'verification' };
            throw error;
        }
    }
    const { statusCode, data, respHeaders } = response;
    if (statusCode >= 400 && statusCode <= 599) {
        const error = new Error(`xlys HTTP ${statusCode}`);
        error.sourceFailure = { reason: 'http', statusCode };
        throw error;
    }
    if (!data.trim() || /<title>\s*(?:Attention Required!|403 Forbidden)/i.test(data)) {
        throw new Error('xlys invalid response');
    }
    // 只在源内复用正常页面的会话，不把 Cookie 放进播放地址的 headers。
    if (sameSite && !sessionCookie && requestHeaders === headers &&
        (!response.finalUrl || response.finalUrl.startsWith(siteRoot))) {
        sessionCookie = respHeaders?.['set-cookie']?.split(/[;,]/, 1)[0] || '';
    }
    return data;
}

async function getCards(ext) {
    ext = argsify(ext);
    const page = ext.page || 1;
    const filtering = ext.type === 'filter';
    let url = `${appConfig.site}/s/all/${page}`;
    if (filtering && ext.filters) {
        url = `${appConfig.site}/s/${ext.filters.cat || 'all'}/${page}?type=${ext.filters.type || ''}&year=${ext.filters.year || ''}&order=${ext.filters.order || ''}`;
        if (ext.filters.area) url += `&area=${ext.filters.area}`;
    } else if (!filtering && ext.url) {
        url = appConfig.site + ext.url.replace(/\/1(?=\?|$)/, `/${page}`);
    }

    const $ = cheerio.load(await fetchData(url));
    const cards = extractCards($);
    if (Number(page) === 1 && !ext.filters && !cards.length) throw new Error('xlys missing list');
    if (filtering && !ext.filters) {
        $('.xl-compact-filter > dl').each((_, e) => {
            const name = $(e).find('dt').text().replace(/：/g, '').trim();
            if (filter.some((f) => f.name === name)) return
            const isCategory = name === '影视类型';

            const values = [];
            let key = '';

            $(e)
                .find('dd > a')
                .each((_, each) => {
                    const subname = $(each).text().trim();
                    const path = $(each).attr('href') || '';

                    let value = '';
                    let currentKey = '';

                    if (isCategory) {
                        // /s/xxx
                        value = path.replace('/s/', '');
                        currentKey = 'cat';
                    } else {
                        // /s/all?type=xxx
                        const query = path.replace(/\/s\/all\??/, '');
                        const [k, v] = query.split('=');

                        currentKey = k;
                        value = v || '';
                    }

                    if (!key) key = currentKey;

                    values.push({
                        n: subname,
                        v: subname === '不限' ? '' : value,
                    });
                });

            filter.push({
                name,
                key,
                init: values[0]?.v || '',
                value: values,
            });
        });
    }
    return jsonify(filtering ? { list: cards, filter } : { list: cards });
}

function extractCards($) {
    const cards = [];
    $('.movie-card').each((_, each) => {
        const path = $(each).find('a').attr('href');
        cards.push({
            vod_id: path,
            vod_name: $(each).find('.card-info > h4').text(),
            vod_pic: $(each).find('.card-img img').attr('data-src'),
            vod_remarks: $(each).find('.episode-badge').text(),
            vod_pubdate: $(each).find('.card-meta').text(),
            ext: {
                url: appConfig.site + path,
            },
        });
    });
    return cards
}

async function getTracks(ext) {
    const { url } = argsify(ext);
    let groups = [];

    const $ = cheerio.load(await fetchData(url));
    const metadata = { genres: [], episodeCount: 0 };
    const year = $('h1').first().text().match(/\b(?:19|20)\d{2}\b/);
    if (year) metadata.year = Number(year[0]);
    $('.info-item').each((_, item) => {
        const $item = $(item);
        const label = $item.find('.info-label').text().trim();
        if (label === '类型：') {
            $item.find('a.info-value').each((_, genre) => metadata.genres.push($(genre).text().trim()));
        } else if (label === '集数：') {
            metadata.episodeCount = Number($item.find('.info-value').text().trim()) || 0;
        }
    });
    let group = {
        title: '在线',
        tracks: [],
    };
    $('a.play-item').each((_, each) => {
        let path = $(each).attr('href') ?? '';
        if (path.startsWith('/play/') || path.startsWith('/guoju/play/')) {
            group.tracks.push({
                name: $(each).text(),
                pan: '',
                ext: {
                    url: appConfig.site + path,
                },
            });
        }
    });
    if (!group.tracks.length) throw new Error('xlys missing playlist');
    groups.push(group);
    return jsonify({ list: groups, metadata })
}

async function getPlayinfo(ext) {
    try {
        return await resolvePlayinfo(argsify(ext));
    } catch (error) {
        if (error.sourceFailure) return jsonify({ sourceFailure: error.sourceFailure });
        throw error;
    }
}

async function resolvePlayinfo({ url }) {
    const data = await fetchData(url);
    let pid = data.match(/var pid = (\d+);/)[1];
    let currentTimeMillis = Date.now();
    let str4 = pid + '-' + currentTimeMillis;
    let md5Hash = CryptoJS.MD5(str4).toString(CryptoJS.enc.Hex);
    while (md5Hash.length < 32) {
        md5Hash = '0' + md5Hash;
    }
    md5Hash = md5Hash.toLowerCase();
    let key = CryptoJS.enc.Utf8.parse(md5Hash.slice(0, 16));
    let encrypted = CryptoJS.AES.encrypt(CryptoJS.enc.Utf8.parse(str4), key, {
        mode: CryptoJS.mode.ECB,
        padding: CryptoJS.pad.Pkcs7,
    });
    let encryptedHex = encrypted.ciphertext.toString(CryptoJS.enc.Hex);
    let encryptedString = encryptedHex.toUpperCase();
    let lines = appConfig.site + '/lines?t=' + currentTimeMillis + '&sg=' + encryptedString + '&pid=' + pid;
    // /lines 是 JSON API，回退 Accept 为 */*
    const data2 = await fetchData(lines, { ...headers, Accept: '*/*' });
    let lineData;
    try {
        lineData = JSON.parse(data2).data || {};
    } catch (_) {
        return jsonify({ urls: [] });
    }

    if (lineData.url3) {
        let url3 = lineData.url3;
        let play = url3.includes(',') ? url3.split(',')[0].trim() : url3.trim();
        return jsonify({
            urls: [play],
            headers: [headers],
        })
    }
    const god = `${appConfig.site}/god/${pid}${lineData.tos ? '?type=1' : ''}`;
    const result = await fetchData(god, {
        'User-Agent': UA,
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
    }, {
        t: currentTimeMillis,
        sg: encryptedString,
        verifyCode: lineData.tos ? 888 : 666,
    });
    return jsonify({
        urls: [argsify(result).url],
        headers: [lineData.tos ? { 'User-Agent': UA } : headers],
    });
}

async function search(ext) {
    ext = argsify(ext);
    const cards = [];
    const text = encodeURIComponent(ext.text);
    const page = ext.page || 1;
    if (page > 1) return jsonify({ list: cards });

    const url = appConfig.site + `/search/${text}?code=112`;
    const $ = cheerio.load(await fetchData(url));
    $('.xl-result-item').each((_, each) => {
        const a = $(each).find('a.xl-result-name');
        const path = a.attr('href');
        if (!path) return;
        cards.push({
            vod_id: path,
            vod_name: a.text().trim(),
            vod_pic: $(each).find('.xl-result-poster img').attr('src'),
            vod_remarks: $(each).find('.xl-result-meta p').first().text().trim(),
            ext: {
                url: appConfig.site + path,
            },
        });
    });

    return jsonify({ list: cards });
}
