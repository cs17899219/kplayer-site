// PPnix; ported from Yswag/xptv-extensions, using the public site's stable playlist routes.
const baseUrl = 'https://www.ppnix.com'
const cheerio = createCheerio()
const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    Referer: baseUrl + '/',
}

function detailUrl(value) {
    const path = String(value || '').replace(/^https:\/\/www\.ppnix\.com/, '')
    if (!/^\/cn\/(?:movie|tv)\/\d+\.html$/.test(path)) throw new Error('Invalid PPnix detail URL')
    return baseUrl + path
}

async function pageHtml(url) {
    if (!/^https:\/\/www\.ppnix\.com\/cn\/(?:movie|tv|search)\//.test(url) || /[\s\\?#]/.test(url)) {
        throw new Error('Invalid PPnix request URL')
    }
    const response = await $fetch.get(url, { headers })
    if (response.statusCode < 200 || response.statusCode >= 300) {
        throw new Error('PPnix HTTP ' + response.statusCode)
    }
    if (response.finalUrl && response.finalUrl !== url) throw new Error('Unexpected PPnix redirect')
    const html = response.data || ''
    if (!html.trim()) throw new Error('Empty PPnix page')
    return html
}

function cardsFrom($) {
    if (!$('.lists-content').length) throw new Error('PPnix list structure unavailable')
    const list = []
    const seen = new Set()
    $('a.thumbnail').each((_, element) => {
        const node = $(element)
        const href = node.attr('href') || ''
        if (!/^(?:https:\/\/www\.ppnix\.com)?\/cn\/(?:movie|tv)\/\d+\.html$/.test(href)) return
        const url = detailUrl(href)
        if (seen.has(url)) return
        seen.add(url)
        const image = node.find('img.thumb')
        const name = (image.attr('alt') || '').trim()
        if (!name) return
        let pic = image.attr('src') || ''
        if (pic.startsWith('/')) pic = baseUrl + pic
        if (!/^https:\/\/(?:img\.meituan\.net|www\.ppnix\.com)\/[^\s\\]*$/.test(pic)) pic = ''
        list.push({
            vod_id: url.match(/\/(\d+)\.html$/)[1],
            vod_name: name,
            vod_pic: pic,
            vod_remarks: node.find('.note').text().trim(),
            ext: { url },
        })
    })
    return list
}

function pageNumber(value) {
    const page = Number(value === undefined ? 1 : value)
    if (!Number.isSafeInteger(page) || page < 1) throw new Error('Invalid PPnix page')
    return page
}

async function getConfig() {
    return jsonify({
        title: 'PPnix',
        site: baseUrl,
        tabs: [
            { name: '電影', ext: { id: 'movie' } },
            { name: '電視劇', ext: { id: 'tv' } },
        ],
    })
}

async function getCards(extStr) {
    const { id = 'movie', page: inputPage, filters = {} } = argsify(extStr)
    if (id !== 'movie' && id !== 'tv') throw new Error('Invalid PPnix category')
    const page = pageNumber(inputPage)
    const parts = ['type', 'country', 'year'].map(key => {
        const value = String(filters[key] || '')
        if (/[\s/\\?#-]/.test(value)) throw new Error('Invalid PPnix filter')
        return encodeURIComponent(value)
    })
    parts.push(page > 1 ? String(page - 1) : '')
    const suffix = parts.join('-')
    const url = baseUrl + '/cn/' + id + '/' + (suffix === '---' ? '' : suffix + '-.html')
    const $ = cheerio.load(await pageHtml(url))
    const filter = []
    $('dd').each((_, element) => {
        const label = $(element).prev().text().trim()
        const key = { '类型:': 'type', '国家:': 'country', '年代:': 'year' }[label]
        if (!key) return
        const value = []
        $(element).find('a').each((_, link) => {
            const name = $(link).text().trim()
            if (name) value.push({ n: name, v: name === '全部' ? '' : name })
        })
        if (value.length) filter.push({ key, name: label.replace(/:$/, ''), value })
    })
    return jsonify({ list: cardsFrom($), filter })
}

async function getTracks(extStr) {
    const { url } = argsify(extStr)
    const detail = detailUrl(url)
    const html = await pageHtml(detail)
    const match = html.match(/\bm3u8\s*=\s*(\[[^\]]*\])/)
    if (!match) throw new Error('PPnix episodes unavailable')
    // Parse only a literal string array; never execute page scripts.
    const values = JSON.parse(match[1].replace(/'/g, '"'))
    if (!Array.isArray(values) || !values.length || values.some(v => typeof v !== 'string' || !/^[A-Za-z0-9_-]+$/.test(v))) {
        throw new Error('Invalid PPnix episodes')
    }
    const id = detail.match(/\/(\d+)\.html$/)[1]
    const isTv = detail.includes('/tv/')
    const tracks = [...new Set(values)].map(value => ({
        name: isTv ? '第' + value + '集' : value,
        ext: { url: baseUrl + '/info/m3u8/' + id + '/' + encodeURIComponent(value) + '.m3u8' },
    }))
    return jsonify({ list: [{ title: '正片', tracks }] })
}

async function getPlayinfo(extStr) {
    const { url } = argsify(extStr)
    if (typeof url !== 'string' || !/^https:\/\/www\.ppnix\.com\/info\/m3u8\/\d+\/[A-Za-z0-9_-]+\.m3u8$/.test(url)) {
        throw new Error('Invalid PPnix playback URL')
    }
    return jsonify({ urls: [url], headers: [{ 'User-Agent': headers['User-Agent'], Referer: baseUrl + '/' }] })
}

async function search(extStr) {
    const { text = '', page: inputPage } = argsify(extStr)
    const keyword = String(text).trim().replace(/-/g, ' ')
    if (!keyword) return jsonify({ list: [] })
    const page = pageNumber(inputPage)
    const url = baseUrl + '/cn/search/' + encodeURIComponent(keyword) + '-' + (page > 1 ? page - 1 : '') + '-.html'
    const $ = cheerio.load(await pageHtml(url))
    return jsonify({ list: cardsFrom($) })
}
