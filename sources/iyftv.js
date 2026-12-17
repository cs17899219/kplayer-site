const IYF_SITE = 'https://www.iyf.tv'
const IYF_API = 'https://m10.iyf.tv'
const IYF_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.3'
const iyfCrypto = createCryptoJS()
let iyfKeys = null

function iyfId(value) {
    if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,200}$/.test(value)) {
        throw new Error('IYF: invalid video ID')
    }
    return value
}

function iyfPage(value) {
    if (value === undefined) return 1
    const page = Number(value)
    if (!Number.isSafeInteger(page) || page < 1) throw new Error('IYF: invalid page')
    return page
}

function iyfHttp(value) {
    // biome-ignore lint/suspicious/noControlCharactersInRegex: Reject controls before parsing untrusted URLs.
    if (typeof value !== 'string' || /[\s\\\u0000-\u001f\u007f]/.test(value)) {
        throw new Error('IYF: invalid HTTP URL')
    }
    const match = /^https?:\/\/([^/?#]+)(?:[/?#]|$)/i.exec(value)
    const authority = match && /^([a-z0-9.-]+)(?::(\d{1,5}))?$/i.exec(match[1])
    if (!authority) throw new Error('IYF: invalid HTTP URL authority')
    const host = authority[1].toLowerCase()
    // Only public DNS names: reject IP literals, local names and ambiguous numeric hosts.
    if (host.length > 253 || !host.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)) ||
        !/\.[a-z]{2,63}$/.test(host) || /(?:^|\.)(?:localhost|local|internal|lan|home|test|invalid|example)$/.test(host) ||
        /(?:^|\.)localhost\./.test(host) || /\.(?:localdomain|home\.arpa)$/.test(host) ||
        (authority[2] && (Number(authority[2]) < 1 || Number(authority[2]) > 65535))) {
        throw new Error('IYF: non-public HTTP URL')
    }
    return value
}

async function iyfGet(url) {
    const response = await $fetch.get(iyfHttp(url), { headers: { 'User-Agent': IYF_UA } })
    const statusCode = response?.statusCode
    if (statusCode !== 200 || typeof response.data !== 'string') {
        const error = new Error('IYF: HTTP request failed (' + statusCode + ')')
        if (statusCode >= 400 && statusCode <= 599) error.sourceFailure = { reason: 'http', statusCode }
        throw error
    }
    return response.data
}

function iyfInjectJson(html) {
    const match = /\b(?:var|let|const)\s+injectJson\s*=\s*/.exec(html)
    if (!match) throw new Error('IYF: injectJson configuration missing')
    const start = match.index + match[0].length
    if (html[start] !== '{') throw new Error('IYF: injectJson must be strict JSON')
    let depth = 0
    let quoted = false
    let escaped = false
    for (let i = start; i < html.length; i++) {
        const c = html[i]
        if (quoted) {
            if (escaped) escaped = false
            else if (c === '\\') escaped = true
            else if (c === '"') quoted = false
        } else if (c === '"') quoted = true
        else if (c === '{' || c === '[') depth++
        else if (c === '}' || c === ']') {
            if (--depth === 0) {
                try { return JSON.parse(html.slice(start, i + 1)) }
                catch (_) { throw new Error('IYF: injectJson is not strict JSON') }
            }
        }
    }
    throw new Error('IYF: incomplete injectJson configuration')
}

async function iyfLoadKeys() {
    if (iyfKeys) return iyfKeys
    const config = iyfInjectJson(await iyfGet(IYF_SITE))
    const keys = Array.isArray(config?.config) && config.config[0]?.pConfig
    if (!keys || typeof keys.publicKey !== 'string' || !keys.publicKey.trim() ||
        !(typeof keys.privateKey === 'string' || Array.isArray(keys.privateKey)) || !keys.privateKey.length ||
        (Array.isArray(keys.privateKey) && !keys.privateKey.every(key => typeof key === 'string' && key.length > 0))) {
        throw new Error('IYF: invalid public API key configuration')
    }
    iyfKeys = { publicKey: keys.publicKey, privateKey: keys.privateKey }
    return iyfKeys
}

function iyfSignature(keys, query) {
    return iyfCrypto.MD5(keys.publicKey + '&' + query.toLowerCase() + '&' +
        keys.privateKey[Date.now() % keys.privateKey.length]).toString()
}

async function iyfInfo(url, query, signed) {
    if (signed) {
        const keys = await iyfLoadKeys()
        query += '&vv=' + iyfSignature(keys, query) + '&pub=' + encodeURIComponent(keys.publicKey)
    }
    let body
    try { body = JSON.parse(await iyfGet(url + '?' + query)) }
    catch (error) {
        if (error instanceof SyntaxError) throw new Error('IYF: API returned invalid JSON')
        throw error
    }
    if (!body || body.success === false ||
        ['code', 'ret'].some(key => body[key] !== undefined && ![0, 1, 200, '0', '1', '200'].includes(body[key])) ||
        !body.data || !Array.isArray(body.data.info) || !body.data.info.length ||
        !body.data.info[0] || typeof body.data.info[0] !== 'object' || Array.isArray(body.data.info[0])) {
        throw new Error('IYF: malformed or unsuccessful API envelope')
    }
    return body.data.info[0]
}

function iyfCards(info, searching) {
    if (!Array.isArray(info.result)) throw new Error('IYF: missing result list')
    return info.result.map(item => {
        if (!item || typeof item.title !== 'string' || !item.title.trim()) throw new Error('IYF: invalid card')
        const key = iyfId(searching ? item.contxt : item.key)
        let picture = searching ? item.imgPath : item.image
        if (picture === undefined || picture === null || picture === '') picture = ''
        else {
            if (typeof picture !== 'string') throw new Error('IYF: invalid card image')
            if (picture.startsWith('//')) picture = 'https:' + picture
            picture = iyfHttp(picture)
        }
        return { vod_id: key, vod_name: item.title, vod_pic: picture,
            vod_remarks: String(item.lastName || item.cid || ''), ext: { key } }
    })
}

async function getConfig(extStr) {
    argsify(extStr)
    return jsonify({ ver: 1, title: '愛壹帆', site: IYF_API, tabs: [
        { name: '电影', ext: { id: '3' } },
        { name: '电视', ext: { id: '4' } },
        { name: '综艺', ext: { id: '5' } },
        { name: '动漫', ext: { id: '6' } },
        { name: '短剧', ext: { id: '4,155' } },
        { name: '体育', ext: { id: '95' } },
        { name: '纪录片', ext: { id: '7' } }
    ] })
}

async function getCards(extStr) {
    const ext = argsify(extStr)
    if (!['3', '4', '5', '6', '4,155', '95', '7'].includes(ext.id)) throw new Error('IYF: invalid category')
    const info = await iyfInfo(IYF_API + '/api/list/Search',
        'cinema=1&page=' + iyfPage(ext.page) + '&size=36&orderby=0&desc=1&cid=0,1,' + ext.id + '&isserial=-1&isIndex=-1&isfree=-1', true)
    return jsonify({ list: iyfCards(info, false) })
}

async function getTracks(extStr) {
    const key = iyfId(argsify(extStr).key)
    const info = await iyfInfo(IYF_API + '/v3/video/languagesplaylist',
        'cinema=1&vid=' + key + '&lsk=1&taxis=0&cid=0,1,4,133', true)
    if (!Array.isArray(info.playList) || !info.playList.length) throw new Error('IYF: missing playlist')
    const seen = new Set()
    const tracks = info.playList.map(item => {
        if (!item || typeof item.name !== 'string' || !item.name.trim()) throw new Error('IYF: invalid episode')
        const episode = iyfId(item.key)
        if (seen.has(episode)) throw new Error('IYF: duplicate episode ID')
        seen.add(episode)
        return { name: item.name, ext: { key: episode, url: IYF_SITE + '/play/' + episode } }
    })
    return jsonify({ list: [{ title: '默认分组', tracks }] })
}

async function getPlayinfo(extStr) {
    const key = iyfId(argsify(extStr).key)
    let info
    try {
        info = await iyfInfo(IYF_API + '/v3/video/play',
            'cinema=1&id=' + key + '&a=0&lang=none&usersign=1&region=GL.&device=1&isMasterSupport=1', true)
    } catch (error) {
        if (error.sourceFailure) return jsonify({ sourceFailure: error.sourceFailure })
        throw error
    }
    if (!Array.isArray(info.flvPathList)) throw new Error('IYF: missing playback paths')
    const keys = await iyfLoadKeys()
    const urls = []
    info.flvPathList.forEach(path => {
        if (!path || typeof path !== 'object') throw new Error('IYF: invalid playback path')
        if (!path.isHls) return
        const link = iyfHttp(path.result)
        if (link.includes('#')) throw new Error('IYF: unexpected media URL fragment')
        const url = link + (link.includes('?') ? (/[?&]$/.test(link) ? '' : '&') : '?') +
            'vv=' + iyfSignature(keys, '') + '&pub=' + encodeURIComponent(keys.publicKey)
        if (!urls.includes(url)) urls.push(url)
    })
    if (!urls.length) throw new Error('IYF: no HLS playback URL')
    return jsonify({ urls })
}

async function search(extStr) {
    const ext = argsify(extStr)
    if (typeof ext.text !== 'string' || !ext.text.trim()) throw new Error('IYF: missing search text')
    const info = await iyfInfo('https://rankv21.iyf.tv/v3/list/briefsearch',
        'tags=' + encodeURIComponent(ext.text) + '&orderby=4&page=' + iyfPage(ext.page) +
        '&size=10&desc=0&isserial=-1&istitle=true', false)
    return jsonify({ list: iyfCards(info, true) })
}
