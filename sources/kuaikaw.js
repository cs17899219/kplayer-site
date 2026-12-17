// 河马剧场：只列出站点公开的免费章节，播放时重新取得地址。
const SITE = 'https://www.kuaikaw.cn';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const cheerio = createCheerio();
const headers = { 'User-Agent': UA };

function positive(value) {
    const text = String(value);
    if (!/^[1-9]\d*$/.test(text)) throw new Error('无效的编号或页码');
    return text;
}

function pageUrl(url, pattern) {
    if (typeof url !== 'string' || !url.startsWith(SITE + '/') || !pattern.test(url.slice(SITE.length))) {
        throw new Error('无效的本站页面地址');
    }
    return url;
}

function mediaUrl(url) {
    if (typeof url !== 'string' || !/^https:\/\/dzzt-video\.cbread\.cn\/[^\s\\]*$/i.test(url)) {
        throw new Error('无效或未知的媒体地址');
    }
    return url;
}

async function checked(response) {
    const r = await response;
    const { statusCode } = r;
    if (statusCode !== 200) {
        const error = new Error('HTTP ' + statusCode);
        if (statusCode >= 400 && statusCode <= 599) error.sourceFailure = { reason: 'http', statusCode };
        throw error;
    }
    if (!r.data || typeof r.data !== 'string') throw new Error('站点返回空正文');
    return r.data;
}

async function page(url) {
    const html = await checked($fetch.get(url, { headers }));
    const text = cheerio.load(html)('script#__NEXT_DATA__').text();
    if (!text) throw new Error('缺少站点页面数据');
    const props = JSON.parse(text).props?.pageProps;
    if (!props || typeof props !== 'object') throw new Error('页面数据格式变化');
    return props;
}

function cards(books) {
    if (!Array.isArray(books)) throw new Error('缺少剧集列表');
    return books.map(book => {
        const id = positive(book.bookId);
        if (typeof book.bookName !== 'string' || !book.bookName.trim()) throw new Error('剧集标题缺失');
        const pic = typeof book.coverWap === 'string' && /^https:\/\/seoali\.zqkanshu\.com\/[^\s\\]+$/i.test(book.coverWap) ? book.coverWap : '';
        return { vod_id: id, vod_name: book.bookName, vod_pic: pic,
            vod_remarks: `${book.totalChapterNum || '?'}集`, ext: { id, url: `${SITE}/drama/${id}` } };
    });
}

async function getConfig() {
    const props = await page(SITE + '/browse');
    if (!Array.isArray(props.typeThreeList) || !props.typeThreeList.length) throw new Error('缺少分类');
    const tabs = props.typeThreeList.map(cat => {
        const id = cat.typeThreeIds?.join('-');
        if (!/^\d+(?:-\d+)*$/.test(id) || !cat.name) throw new Error('分类数据格式变化');
        return { name: cat.name, ext: { id } };
    });
    return jsonify({ title: '河馬短劇', site: SITE, tabs });
}

async function getCards(extStr) {
    const { id = '0', page: number = 1 } = argsify(extStr);
    if (!/^\d+(?:-\d+)*$/.test(String(id))) throw new Error('无效的分类');
    const p = positive(number);
    const props = await page(id === '0' && p === '1' ? SITE + '/browse' : `${SITE}/browse/${id}${p === '1' ? '' : '/' + p}`);
    if (Number(props.page) !== Number(p)) throw new Error('站点未返回所请求分页');
    return jsonify({ list: cards(props.bookList) });
}

async function getTracks(extStr) {
    const ext = argsify(extStr);
    const id = positive(ext.id);
    const url = ext.url || `${SITE}/drama/${id}`;
    pageUrl(url, /^\/drama\/[1-9]\d*$/);
    if (url !== `${SITE}/drama/${id}`) throw new Error('剧集编号与地址不一致');
    const props = await page(url);
    if (!Array.isArray(props.chapterList)) throw new Error('缺少章节数据');
    const seen = new Set();
    const tracks = props.chapterList.filter(ch => String(ch.isCharge) === '0').map(ch => {
        const chapter = positive(ch.chapterId);
        if (seen.has(chapter)) return null;
        seen.add(chapter);
        return { name: ch.chapterName || `第${ch.chapterIndex}集`, ext: { url: `${SITE}/episode/${id}/${chapter}` } };
    }).filter(Boolean);
    if (!tracks.length) throw new Error('没有公开免费章节');
    return jsonify({ list: [{ title: '免费章节', tracks }] });
}

async function getPlayinfo(extStr) {
    const { url } = argsify(extStr);
    pageUrl(url, /^\/episode\/[1-9]\d*\/[1-9]\d*$/);
    const chapterId = url.split('/').pop();
    let props;
    try {
        props = await page(url);
    } catch (error) {
        if (error.sourceFailure) return jsonify({ sourceFailure: error.sourceFailure });
        throw error;
    }
    if (!Array.isArray(props.chapterList)) throw new Error('缺少章节数据');
    const chapter = props.chapterList.find(ch => String(ch.chapterId) === chapterId);
    if (!chapter || String(chapter.isCharge) !== '0') throw new Error('此章节不支持公开免费观看');
    const video = chapter.chapterVideoVo;
    const media = mediaUrl(video?.mp4 || video?.m3u8);
    return jsonify({ urls: [media], headers: [{ 'User-Agent': UA, Referer: SITE + '/' }] });
}

async function search(extStr) {
    const { text, page: number = 1 } = argsify(extStr);
    if (typeof text !== 'string' || !text.trim()) throw new Error('缺少搜索词');
    const p = positive(number);
    // 普通公开搜索接口要求 pname；不复用浏览器 Cookie 或持久化访客标识。
    const raw = await checked($fetch.post(SITE + '/seo/video/6007', JSON.stringify({ sourceType: 1, keyword: text, index: Number(p) }), {
        headers: { ...headers, 'Content-Type': 'application/json', pname: 'www.kuaikaw.cn',
            tmpid: Date.now().toString(36) + Math.random().toString(36).slice(2),
            Referer: SITE + '/search?searchValue=' + encodeURIComponent(text) }
    }));
    const result = JSON.parse(raw);
    if (result.retCode !== 0) throw new Error('站点搜索失败');
    return jsonify({ list: cards(result.data?.bookList), page: Number(p) });
}
