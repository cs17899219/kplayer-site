const cheerio = createCheerio()
const SITE = 'https://ani.girigirilove.com'
const API = 'https://m3u8.girigirilove.com/api.php/Vod/'
const headers = {
  Referer: SITE + '/',
  Origin: SITE,
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  Accept: 'application/json',
}
const appConfig = {
  ver: 2,
  title: 'ギリギリ动漫',
  site: SITE,
  capabilities: { cardMetadata: true },
  tabs: [
    { name: '日番', ext: { typeId: 2 } },
    { name: '美番', ext: { typeId: 3 } },
    { name: '剧场版', ext: { typeId: 21 } },
  ],
}

async function getConfig() {
  return jsonify(appConfig)
}

async function api(method, params) {
  const query = Object.keys(params).map(key => encodeURIComponent(key) + '=' + encodeURIComponent(params[key])).join('&')
  const response = await $fetch.get(API + method + '?' + query, { headers })
  if (Number.isInteger(response.statusCode) && response.statusCode >= 400 && response.statusCode <= 599) {
    const error = new Error('GiriGiri HTTP ' + response.statusCode)
    error.sourceFailure = { reason: 'http', statusCode: response.statusCode }
    throw error
  }
  const body = typeof response.data === 'string' ? JSON.parse(response.data) : response.data
  if (!body || ![1, 200].includes(Number(body.code)) || !body.info) {
    throw new Error('GiriGiri API failed (' + (body && body.code) + ')')
  }
  return body.info
}

function pageOffset(ext) {
  const page = Number(ext.page || 1)
  if (!Number.isInteger(page) || page < 1) throw new Error('Invalid GiriGiri page')
  return (page - 1) * 20
}

function decodeText(value) {
  // Escape markup first: decode entities without interpreting API text as HTML.
  return cheerio.load('<span>' + String(value || '').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</span>')('span').text()
}

function cardMetadata(vod) {
  const id = String(vod.vod_id)
  if (!/^\d+$/.test(id)) throw new Error('Invalid GiriGiri video ID')
  const picture = vod.vod_pic || ''
  return {
    vod_id: '/bangumi/' + id + '/',
    vod_name: decodeText(vod.vod_name),
    vod_pic: picture.startsWith('upload/') ? 'https://jpg.girigirilove.net/' + picture : picture,
    vod_remarks: decodeText(vod.vod_remarks),
    ext: { vodId: id, url: SITE + '/detail/' + id },
  }
}

function cardsResult(data) {
  if (!Array.isArray(data.rows)) throw new Error('Invalid GiriGiri list response')
  return jsonify({ list: data.rows.map(cardMetadata) })
}

async function getCard(ext) {
  const id = videoId(argsify(ext))
  return jsonify(cardMetadata(await api('get_detail', { vod_id: id })))
}

async function getCards(ext) {
  ext = argsify(ext)
  const oldTab = String(ext.url || '').match(/\/show\/(\d+)/)
  const typeId = Number(ext.typeId || (oldTab && oldTab[1]))
  if (![2, 3, 21].includes(typeId)) throw new Error('Invalid GiriGiri category')
  return cardsResult(await api('get_list', { type_id: typeId, offset: pageOffset(ext), limit: 20 }))
}

async function search(ext) {
  ext = argsify(ext)
  return cardsResult(await api('get_list', { vod_name: ext.text || '', offset: pageOffset(ext), limit: 20 }))
}

function videoId(ext) {
  const match = String(ext.url || '').match(/\/(?:bangumi|detail|play|Girigiri)\/(\d+)(?:[\/?#-]|$)/i)
  const id = String(ext.vodId || (match && match[1]) || '')
  if (!/^\d+$/.test(id)) throw new Error('Invalid GiriGiri detail URL')
  return id
}

function playGroups(detail, id) {
  if (typeof detail.vod_play_from !== 'string' || typeof detail.vod_play_url !== 'string') {
    throw new Error('Invalid GiriGiri playback response')
  }
  const names = detail.vod_play_from.split('$$$')
  return detail.vod_play_url.split('$$$').map((line, sourceIndex) => ({
    title: (names[sourceIndex] || '线路' + (sourceIndex + 1)).replace(/chs|cht|db/gi, name => ({ chs: '简体', cht: '繁体', db: '杜比音效' })[name.toLowerCase()]),
    tracks: line.split('#').filter(entry => entry.trim()).map((entry, episodeIndex) => {
      const separator = entry.indexOf('$')
      const name = separator < 0 ? String(episodeIndex + 1) : entry.slice(0, separator).trim()
      const mediaUrl = (separator < 0 ? entry : entry.slice(separator + 1)).trim()
      return {
        name, pan: '', mediaUrl,
        ext: { vodId: id, sourceIndex, episodeIndex, url: SITE + '/play/' + id + '?sourceIndex=' + sourceIndex + '&episodeIndex=' + episodeIndex },
      }
    }),
  }))
}

async function getTracks(ext) {
  ext = argsify(ext)
  const id = videoId(ext)
  const detail = await api('get_detail', { vod_id: id })
  const groups = playGroups(detail, id)
  return jsonify({
    card: cardMetadata(detail),
    list: groups.map(group => ({ title: group.title, tracks: group.tracks.map(({ mediaUrl, ...track }) => track) })),
    metadata: {
      year: Number(detail.vod_year) || undefined,
      genres: String(detail.vod_class || '').split(',').map(value => value.trim()).filter(Boolean),
      episodeCount: Math.max(0, ...groups.map(group => group.tracks.length)),
    },
  })
}

async function getPlayinfo(ext) {
  ext = argsify(ext)
  const id = videoId(ext)
  const legacy = String(ext.url || '').match(/\/(?:play|Girigiri)\/\d+-(\d+)-(\d+)(?:\/|\.html|$)/i)
  const sourceIndex = Number(ext.sourceIndex ?? (legacy ? Number(legacy[1]) - 1 : NaN))
  const episodeIndex = Number(ext.episodeIndex ?? (legacy ? Number(legacy[2]) - 1 : NaN))
  if (![sourceIndex, episodeIndex].every(index => Number.isInteger(index) && index >= 0)) {
    throw new Error('Invalid GiriGiri episode')
  }
  let detail
  try {
    detail = await api('get_detail', { vod_id: id })
  } catch (error) {
    if (error.sourceFailure) return jsonify({ sourceFailure: error.sourceFailure })
    throw error
  }
  const track = playGroups(detail, id)[sourceIndex]?.tracks[episodeIndex]
  if (!track || !/^https?:\/\/[^\s/]+\/[^\s]*$/i.test(track.mediaUrl)) {
    throw new Error('GiriGiri episode has no playable URL')
  }
  return jsonify({ urls: [track.mediaUrl], headers: { Referer: SITE + '/', Origin: SITE, 'User-Agent': headers['User-Agent'] } })
}
