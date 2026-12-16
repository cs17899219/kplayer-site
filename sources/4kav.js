// tv
// 修复记录（2026-08-20 实测）：
// 1. 站点域名 4kmp.com → 4k-av.com（旧域名 301 整体迁移）。
// 2. 站点校验 Accept/Accept-Language 头，仅 UA 一律 403；Accept-Language 由
//    KPlayer `$fetch` 默认头接管（设置页「内容语言」驱动），浏览器式 Accept
//    由插件显式声明（2026-08-21 起平台默认 Accept 改 */*，见 HEADERS）。
// 3. 搜索正确参数是 x（站点表单 input name=x）：/s?q= 被 CF WAF 永封
//    （Attention Required），/s?x= 正常。高频搜索触发全站限频 403（自定义页，
//    IP 级，数十分钟级）。仅明确挑战页请求浏览器，普通拒绝不重试。
// 4. tabs URL 必须带尾斜杠：无斜杠时站点 301，dart:io 跟随重定向会把 UA
//    重置为 Dart 默认 UA（其余自定义头保留），第二跳被按 UA 403（首页无重定向所以一直正常）。
//    平台侧已将 worker dio 的 HttpClient.userAgent 置空根治此问题。

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1'

// 站点按 vary: User-Agent 校验请求头：仅 UA 一律 403，必须带浏览器式 Accept
//（Accept-Language 由 $fetch 平台默认补）。
const HEADERS = {
    'User-Agent': UA,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
}

let appConfig = {
    ver: 1,
    title: '4k-av',
    site: 'https://4k-av.com',
    tabs: [
        {
            name: '首頁',
            ext: {
                id: 0,
                url: 'https://4k-av.com/',
            },
        },
        {
            name: '電影',
            ext: {
                id: 1,
                url: 'https://4k-av.com/movie/',
            },
        },
        {
            name: '電視劇',
            ext: {
                id: 2,
                url: 'https://4k-av.com/tv/',
            },
        },
    ],
}

async function getConfig() {
    return jsonify(appConfig)
}

function isChallenge({ statusCode, respHeaders, data }) {
    if (statusCode === 429 || statusCode === 522) return false
    return respHeaders?.['cf-mitigated'] === 'challenge' ||
        (/<title>Just a moment/i.test(data) && data.includes('/cdn-cgi/challenge-platform/'))
}

async function fetchPage(url) {
    const send = () => $fetch.get(url, { headers: HEADERS })
    let response = await send()
    if (isChallenge(response)) {
        const verified = await $utils.openSafari(`${appConfig.site}/`, UA, {
            autoCloseSelector: '#MainContent_newestlist .virow .NTMitem',
        })
        if (verified) response = await send()
        if (isChallenge(response)) {
            const error = new Error('4k-av browser verification failed')
            error.sourceFailure = { reason: 'verification' }
            throw error
        }
    }
    const { statusCode, data } = response
    if (statusCode >= 400 && statusCode <= 599) {
        const error = new Error(`4k-av HTTP ${statusCode}`)
        error.sourceFailure = { reason: 'http', statusCode }
        throw error
    }
    if (!data.trim() || /<title>\s*(?:Attention Required!|403 Forbidden)/i.test(data)) {
        throw new Error('4k-av invalid page')
    }
    return data
}

async function getCards(ext) {
    ext = argsify(ext)
    // 頁數寫入cache
    var lastPage = {
        0: 1,
        1: 1,
        2: 1,
    }
    let val = $cache.get('av')
    if (val) {
        try {
            lastPage = JSON.parse(val)
        } catch (e) {
            $print(`lastPage parse failed: ${e}`)
        }
    }

    let cards = []
    let { id, page = 1, url } = ext

    if (page > 1) {
        url += `page-${lastPage[id] - page + 1}.html`
    }

    const data = await fetchPage(url)

    const elems = $html.elements(data, '#MainContent_newestlist .virow .NTMitem')
    elems.forEach((element) => {
        const href = $html.attr(element, '.title a', 'href')
        const title = $html.text(element, '.title h2')
        const cover = $html.attr(element, '.poster img', 'src')
        const subTitle = $html.text(element, 'label[title=分辨率]').split('/')[0]
        cards.push({
            vod_id: href,
            vod_name: title,
            vod_pic: cover,
            vod_remarks: subTitle,
            ext: {
                url: `${appConfig.site}${href}`,
            },
        })
    })

    // get lastpage
    if (Number(page) === 1) {
        if (!cards.length) throw new Error('4k-av missing list')
        const pageNumber = $html.text(data, '#MainContent_header_nav .page-number')
        const num = Number(pageNumber.split('/')[1])
        if (Number.isInteger(num) && num > 0) {
            lastPage[id] = num
            $cache.set('av', JSON.stringify(lastPage))
        }
    }

    return jsonify({
        list: cards,
    })
}

async function getTracks(ext) {
    ext = argsify(ext)
    let tracks = []
    let url = ext.url

    const data = await fetchPage(url)

    // 檢查是不是多集
    let playlist = $html.elements(data, '#rtlist li')
    if (playlist.length > 0) {
        playlist.forEach((element) => {
            let name = $html.text(element, 'span')
            let url = $html.attr(element, 'img', 'src').replace('screenshot.jpg', '')
            if (!name || !url) throw new Error('4k-av incomplete episode')
            tracks.push({
                name: name,
                pan: '',
                ext: {
                    url,
                },
            })
        })
    } else {
        if (!$html.attr(data, '#MainContent_videowindow video source', 'src')) {
            throw new Error('4k-av missing playlist or video')
        }
        tracks.push({
            name: '播放',
            pan: '',
            ext: {
                url,
            },
        })
    }

    return jsonify({
        list: [
            {
                title: '默认分组',
                tracks,
            },
        ],
    })
}

async function getPlayinfo(ext) {
    ext = argsify(ext)
    let url = ext.url.replace('www.', '')

    try {
        const data = await fetchPage(url)
        const playUrl = $html.attr(data, '#MainContent_videowindow video source', 'src')
        return jsonify({ urls: [playUrl] })
    } catch (error) {
        if (error.sourceFailure) return jsonify({ sourceFailure: error.sourceFailure })
        throw error
    }
}

async function search(ext) {
    ext = argsify(ext)
    let cards = []

    let text = encodeURIComponent(ext.text)
    let url = appConfig.site + `/s?x=${text}`

    const data = await fetchPage(url)

    const elems = $html.elements(data, '#MainContent_newestlist .virow .NTMitem')
    elems.forEach((element) => {
        const href = $html.attr(element, '.title a', 'href')
        const title = $html.text(element, '.title h2')
        const cover = $html.attr(element, '.poster img', 'src')
        const subTitle = $html.text(element, 'label[title=分辨率]').split('/')[0]
        cards.push({
            vod_id: href,
            vod_name: title,
            vod_pic: cover,
            vod_remarks: subTitle,
            ext: {
                url: `${appConfig.site}${href}`,
            },
        })
    })

    return jsonify({
        list: cards,
    })
}
