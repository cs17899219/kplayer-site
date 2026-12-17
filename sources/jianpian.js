const SITE = 'https://api.ztcgi.com';
const HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Linux; Android 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.114 Mobile Safari/537.36',
    Referer: SITE,
};
const tabs = [
    ['首頁', 'home'], ['電影', 1], ['電視劇', 2], ['動漫', 3],
    ['綜藝', 4], ['紀錄片', 50], ['Netflix', 99],
].map(([name, id]) => ({ name, ext: { id } }));
let imageDomain;

function publicUrl(value) {
    // biome-ignore lint/suspicious/noControlCharactersInRegex: Reject controls at the URL trust boundary.
    if (typeof value !== 'string' || /[\s\\\u0000-\u001f\u007f]/.test(value)) throw new Error('Invalid public URL');
    const match = value.match(/^https?:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?::(\d+))?(?:[/?#]|$)/i);
    if (!match || !/\.[a-z]{2,}$/i.test(match[1]) ||
        /(?:^|\.)(?:localhost|local|internal|lan|home|home\.arpa|localdomain|test|invalid)$/i.test(match[1]) ||
        match[1].split('.').some(part => part.startsWith('-') || part.endsWith('-')) ||
        (match[2] && (+match[2] < 1 || +match[2] > 65535))) throw new Error('Invalid public URL');
    return value;
}

function positive(value) {
    if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(+value) || +value < 1) throw new Error('Invalid ID or page');
    return +value;
}

async function api(path) {
    const response = await $fetch.get(SITE + path, { headers: HEADERS });
    const { statusCode } = response;
    if (statusCode !== 200) {
        const error = new Error('HTTP ' + statusCode);
        if (statusCode >= 400 && statusCode <= 599) error.sourceFailure = { reason: 'http', statusCode };
        throw error;
    }
    let result;
    try { result = argsify(response.data); } catch (_) { throw new Error('Invalid API JSON'); }
    if (result.code !== 1 || result.data == null) throw new Error('API request rejected');
    return result.data;
}

async function images() {
    if (!imageDomain) {
        const config = await api('/api/v2/settings/resourceDomainConfig');
        if (typeof config.imgDomain !== 'string') throw new Error('Missing image domain');
        const domain = config.imgDomain.split(',')[0].trim();
        imageDomain = publicUrl(/^https?:\/\//i.test(domain) ? domain : 'https://' + domain).replace(/\/$/, '');
    }
    return imageDomain;
}

async function cards(items, home = false) {
    if (!Array.isArray(items)) throw new Error('Invalid card list');
    if (!items.length) return [];
    const domain = await images();
    return items.map(item => {
        const id = String(positive(home ? item.jump_id : item.id));
        if (typeof item.title !== 'string' || !item.title.trim()) throw new Error('Missing card title');
        const path = item.path || item.thumbnail;
        if (typeof path !== 'string' || !path) throw new Error('Missing poster');
        return {
            vod_id: id, vod_name: item.title,
            vod_pic: publicUrl(/^https?:\/\//i.test(path) ? path : domain + '/' + path.replace(/^\/+/, '')),
            vod_remarks: item.mask || '', ext: { id },
        };
    });
}

function filters() {
    const entries = (values) => values.map(([v, n]) => ({ v, n }));
    return [
        { key: 'cateId', name: '分类', value: entries([
            ['', '全部'], ['1', '剧情'], ['2', '爱情'], ['3', '动画'], ['4', '喜剧'], ['5', '战争'],
            ['6', '歌舞'], ['7', '古装'], ['8', '奇幻'], ['9', '冒险'], ['10', '动作'], ['11', '科幻'],
            ['12', '悬疑'], ['13', '犯罪'], ['14', '家庭'], ['15', '传记'], ['16', '运动'],
            ['18', '惊悚'], ['20', '短片'], ['21', '历史'], ['22', '音乐'], ['23', '西部'], ['24', '武侠'], ['25', '恐怖'],
        ]) },
        { key: 'area', name: '地區', value: entries([['', '全部'], ['1', '国产'], ['3', '香港'], ['6', '台湾'], ['5', '美国'], ['18', '韩国'], ['2', '日本']]) },
        { key: 'year', name: '年代', value: entries([
            ['', '全部'], ['162', '2026'], ['107', '2025'], ['119', '2024'], ['153', '2023'], ['101', '2022'],
            ['118', '2021'], ['16', '2020'], ['7', '2019'], ['2', '2018'], ['3', '2017'], ['22', '2016'], ['2015', '2015以前'],
        ]) },
        { key: 'sort', name: '排序', value: entries([['update', '最新'], ['hot', '最热'], ['rating', '评分']]) },
    ].map(filter => ({ ...filter, init: filter.key === 'sort' ? 'update' : '' }));
}

async function getConfig() {
    return jsonify({ ver: 1, title: '荐片', site: SITE, tabs });
}

async function getCards(extStr) {
    const ext = argsify(extStr);
    const page = positive(ext.page === undefined ? 1 : ext.page);
    const id = ext.id;
    if (!tabs.some(tab => String(tab.ext.id) === String(id))) throw new Error('Unknown category');
    if (id === 'home') {
        if (page > 1) return jsonify({ list: [] });
        return jsonify({ list: await cards(await api('/api/slide/list?pos_id=88'), true) });
    }
    if (+id === 50 || +id === 99) {
        // These upstream editorial sections are single-page collections.
        if (page > 1) return jsonify({ list: [] });
        const sections = await api(`/api/dyTag/list?category_id=${id}&page=${page}`);
        if (!Array.isArray(sections) || sections.some(section => !Array.isArray(section.dataList))) throw new Error('Invalid editorial sections');
        const items = sections.flatMap(section => section.dataList);
        const unique = new Map(items.map(item => [String(item.id), item]));
        return jsonify({ list: await cards([...unique.values()]) });
    }
    const selected = ext.filters || {};
    for (const filter of filters()) {
        if (selected[filter.key] !== undefined && !filter.value.some(item => item.v === String(selected[filter.key]))) throw new Error('Invalid filter');
    }
    const enc = encodeURIComponent;
    const path = `/api/crumb/list?fcate_pid=${id}&area=${enc(selected.area || '')}&year=${enc(selected.year || '')}&type=0&sort=${enc(selected.sort || 'update')}&page=${page}&category_id=${enc(selected.cateId || '')}`;
    return jsonify({ list: await cards(await api(path)), filter: filters() });
}

async function detail(id) {
    const result = await api(`/api/video/detailv2?id=${positive(id)}`);
    if (!Array.isArray(result.source_list_source)) throw new Error('Missing episode groups');
    return result.source_list_source;
}

function episodeUrl(id, sourceIndex, episodeIndex) {
    return `${SITE}/api/video/detailv2?id=${id}&source=${sourceIndex}&episode=${episodeIndex}`;
}

async function getTracks(extStr) {
    const id = positive(argsify(extStr).id);
    const groups = await detail(id);
    const list = [];
    groups.forEach((group, sourceIndex) => {
        // Some line slots only announce a name, with no episodes available.
        if (group.source_key === 'back_source_list_p2p' || group.source_list == null) return;
        if (typeof group.name !== 'string' || !group.name.trim() || !Array.isArray(group.source_list)) throw new Error('Invalid episode group');
        const tracks = group.source_list.map((item, episodeIndex) => {
            publicUrl(item.url);
            if (typeof item.source_name !== 'string' || !item.source_name.trim()) throw new Error('Missing episode title');
            return { name: item.source_name, ext: {
                id, sourceIndex, episodeIndex, url: episodeUrl(id, sourceIndex, episodeIndex),
                sourceName: group.name, sourceKey: group.source_key || '',
                episodeName: item.source_name, episodeId: String(item.id ?? ''),
            } };
        });
        if (tracks.length) list.push({ title: group.name, tracks });
    });
    if (!list.length) throw new Error('No public HTTP episode tracks');
    return jsonify({ list });
}

async function getPlayinfo(extStr) {
    const ext = argsify(extStr);
    const id = positive(ext.id);
    for (const index of [ext.sourceIndex, ext.episodeIndex]) {
        if (!Number.isSafeInteger(index) || index < 0) throw new Error('Invalid episode index');
    }
    if (ext.url !== episodeUrl(id, ext.sourceIndex, ext.episodeIndex)) throw new Error('Invalid episode reference');
    let groups;
    try {
        groups = await detail(id);
    } catch (error) {
        if (error.sourceFailure) return jsonify({ sourceFailure: error.sourceFailure });
        throw error;
    }
    const group = groups[ext.sourceIndex];
    if (!group || group.source_key === 'back_source_list_p2p') throw new Error('Episode unavailable');
    const episode = group.source_list?.[ext.episodeIndex];
    if (!episode) throw new Error('Episode unavailable');
    if (group.name !== ext.sourceName || (group.source_key || '') !== ext.sourceKey ||
        episode.source_name !== ext.episodeName || String(episode.id ?? '') !== ext.episodeId) {
        throw new Error('Episode order changed; refresh tracks');
    }
    return jsonify({ urls: [publicUrl(episode.url)], headers: HEADERS });
}

async function search(extStr) {
    const ext = argsify(extStr);
    if (typeof ext.text !== 'string' || !ext.text.trim()) throw new Error('Missing search text');
    const page = positive(ext.page === undefined ? 1 : ext.page);
    const data = await api(`/api/v2/search/videoV2?key=${encodeURIComponent(ext.text)}&category_id=88&page=${page}&pageSize=20`);
    return jsonify({ list: await cards(data) });
}
