# 插件维护

本仓 `sources/*.js` 是自建订阅插件的唯一维护版本，直接用于发布与测试。宿主 ABI、身份规则和上游原版快照分别见同级 `kplayer` 仓库的 `docs/reference/xptv-protocol.md`、`docs/architecture/source-system.md` 和 `docs/reference/upstream-xptv-js/`。巡检不依赖 App 仓库。

## 订阅与发布边界

GitHub Pages 从 main 发布到 `https://kplayer.uemind.com`，订阅为 `/sources/subscription.json`。只改插件时不改清单或 ext 地址。跨仓修改、提交、推送和部署须有明确授权。

收录依据：上游 VOD/TV.json 缺失、确有修复，或为 raw.githubusercontent.com 国内可达性镜像；不要因一次超时或验证码移除源。发布后核对线上订阅和脚本 SHA-256，Pages 有延迟，push 不等于发布。App 已缓存的脚本需在源管理中「更新 JS」，再刷新详情。

换 JS 内容不换身份，换 ext URL 则是新身份。候选按 `(sourceId, subscriptionHash)` 并存、手动优先，不自动删除旧源或迁移进度。以下仅是历史身份对照，不是迁移方案，也不能证明删除重加可恢复旧 ID 或已混合进度已修复：

| 源 | 旧 ext 身份 | 自建 ext 身份 |
| --- | --- | --- |
| LIBVIO | 2a01bb52e83c53cd | 421c3abf144a167c |
| ギリギリ动漫 | 8b916b06d3fc23fb | f0e831a3d55a59c9 |
| 雪落影视 | 7268bf4298619acb（bdys.js） | d8bbbb6aacd66610（xlys.js） |
| 独播库 | 77bc9f58b9983314 | 3d2514e1a83e57be |
| AGE动漫 | 334bdfcb8e960f4b | c6f73b159176a8f9 |
| 4k-av | 99cbea3c3ea87b0b | bf4bde354970e2e9 |

## LIBVIO

`sources/libvio.js` 使用 `https://www.libvio.to`：

- 精确匹配 player_aaaa，按 from 经 PLAYER_URL_MAP 选择 `/vid/*` 处理器。encrypt:1/2 按站点格式解密，encrypt:3 原样传处理器。
- 支持 var vid 直出、parse_yd.php GET、parseUrl + rawUrl POST JSON，以及 PARSE_URL／PARSE_BODY POST。parse_yd 不带 Referer，不做业务轮询；两个 POST 分支最多六次尝试、间隔 2s。fatal／code:500 立即失败；network／HTTP 5xx（522 除外）可重试，verification／unavailable／HTTP 4xx／522 不重试。
- getTracks 按 `.detail-source-tab` 顺序，通过 `data-sid` 匹配 `.detail-source-pane` 中的选集；兼容旧版每个 `.playlist-panel` 一个 `.panel-head h3` 的结构。没有解析到选集时才回退到「立即播放」。
- 直接 mp4／m3u8 带 Referer；线路保持 DOM 顺序，不按 CDN 或地理位置排序。
- fetchWithChallenge 对每次调用检测 `__cdn_pow`／`browser verification required`／中文验证提示或 `cf-mitigated: challenge`。打开根站浏览器，以 `autoCloseSelector: 'a.stui-vodlist__thumb'` 判断正常页，仅验证成功后重发原请求一次（包括 parse_yd）。取消或再次受阻报 verification，不解析挑战正文。
- Cookie 交平台管理，不在插件计算 PoW／手动持久化 Cookie。getPlayinfo 透传明确的 sourceFailure，未知错误继续抛出。

历史验证（2026-09-03）：真机会话绑定公网出口 IP，Wi-Fi↔蜂窝需重验；当时 `__cdn_verified` 的 Max-Age 为 1800，不能视为跨出口有效或当前站点承诺。选择器非法／不命中仍需人工确认，当前版本未重新真机验收。

## ギリギリ动漫（ai）

`sources/ai.js` 对接 `ani.girigirilove.com` 的 API：`https://m3u8.girigirilove.com/api.php/Vod/get_list` 接收 type_id、vod_name、offset、limit；详情为 `Vod/get_detail?vod_id=...`。成功 envelope 为 code:1/200、info，`vod_play_from`／`vod_play_url` 按 `$$$` 分线路、`#` 分集、首个 `$` 分名称与地址。不解析 SPA 空壳或进入旧验证码流程。

保留 `/show/` tab ext、`/bangumi/` 详情及一基 `/Girigiri/id-line-episode/` 输入兼容；新选集使用零基 sourceIndex/episodeIndex，播放时重取详情。保持站点线路顺序，不无条件 base64 解码或吞接口错误。声明 capabilities.cardMetadata，实现可选 getCard，getTracks 同时返回根级 card；宿主仍只在详情手动刷新前置调用 getCard，海报和首页不触发它。

## 雪落影视（bdys → xlys）

`sources/xlys.js` 使用 `https://v.xl01.eu.cc`、api=csp_xlys，与旧 bdys ext 不是同身份。不要恢复已跳无关站点的 xl01.com.de。

getConfig 只返回静态分类，不预请求 `/zzzzz`。普通分类按 tab 路径分页，筛选和卡片共用一次请求。正常页面提供的会话只在同站内存中复用，不写进媒体请求头。未解析到有效选集时抛错，避免以空选集覆盖缓存。

搜索 `/search/<关键词>?code=112` 遇 `.xl-code-wrap` 需人工完成，成功后重试一次。结果选择器为 `.xl-result-item / a.xl-result-name / .xl-result-poster img / .xl-result-meta p`。取消、仍受阻、请求异常或空正文不再算作正常的无结果。`/lines` 成功但非 JSON 返回空播放地址。

## 独播库（duboku）

`sources/duboku.js` 年份模板用 `${year || ''}`，空年份不转换为 0；例如 `/vodshow/1--------1---.html`。player_data 的 JSON.parse 有外部数据失败保护。维护时逐字段核对站点 href，错误路由也可能返回 200。

语言／字母筛选未由 getCards 暴露；连续剧类型省略自身“连续剧(2)”选项，是当前范围，不自动扩功能。

## AGE动漫（agedm）

`sources/agedm.js` 的 Vurl 匹配有空值保护，失败返回 `{urls:[]}`；用 Object.prototype.hasOwnProperty.call 检查 player_vip。保留 key.includes('m3u8') 过滤，xigua 的 zkzk_ token 不是直链。API 无结果可返回 `{"code":40050,"message":"参数错误！"}`，data?.videos 兼容该形态，不仅凭这一响应判故障。

## 4k-av（4kav）

`sources/4kav.js` 使用 `https://4k-av.com`，显式 UA 与浏览器式 Accept；Accept-Language 由宿主补充。搜索参数为表单的 x，不是 q。tabs 保留尾斜杠，分页去前导斜杠。

只有明确的挑战头或带挑战脚本的验证页才打开浏览器，验证成功后重试一次。普通 403（包括仅有 `Attention Required!` 的拒绝页）不重试。列表、详情或搜索请求失败抛错；没有选集时必须实际存在视频地址才回退为一条「播放」。

列表／搜索选择器为 `#MainContent_newestlist .virow .NTMitem`，详情为 `#rtlist li`，播放为 `#MainContent_videowindow video source`；page-N.html 倒序，首页最新。`$cache.get('av')` 的 JSON.parse 保留失败保护。

## 元数据与验证

getTracks 根级 metadata 的实际来源：

| 插件 | year／genres／episodeCount |
| --- | --- |
| libvio | `.vod-head-meta` 的 `.vod-eyebrow__item` 取四位年份和 `共 N 集`，`.vod-tags .vod-tag` 取类型；兼容旧版 `.vod-info .vod-meta` 的 `.meta-item` 和逗号分隔类型；不以选集数补齐 |
| xlys | 首个 h1 的 19xx/20xx 年份，`.info-item` 的 `类型：` 链接与 `集数：` 数值；不以选集数补齐 |
| ai | API 的 vod_year、逗号分隔 vod_class、最长选集组长度 |

year 参与 TMDB 定季；标题无季号时按开播年匹配且唯一命中才采用。修改提取须检查实际年份／类型／集数，不仅断言 metadata 对象存在。字段契约见协议。

在本站仓库根目录执行（Node.js 22，首次 `npm ci`）：

- `npm test`：断网可跑。用合成样本验证插件和巡检规则，包括 LIBVIO 新旧选集结构、挑战处理、播放失败分类及ギリギリ API、旧链接、元数据。
- `npm run check`：按本地 `sources/subscription.json` 顺序巡检，单源用 `npm run check -- libvio`（参数是 ext 脚本名去掉 `.js`，如 `xlys`、`agedm`）。新增源须在 `_tests/live.js` 的 profiles 登记分类、搜索词和允许访问的 HTTPS 主机，并补回归样本；未配置不能静默跳过。
- `npm run verify`：只比对本站线上清单及本地订阅引用脚本的非空内容 SHA-256，显示可用的 Last-Modified。不执行下载的 JS、不更新文件、不发布。线上内容不同、文件缺失或网络失败均返回非零。

在线巡检依次检查分类、列表、多集详情、适用的元数据和 getCard、第 2 个选集的播放地址、搜索。优先选列表明确已更新多集的卡片，最多取 4 张；线路分开检查，不能用不同线路各一集冒充多集。只验证播放地址格式，不拉媒体流。仅全部 PASS 返回 0。

- `HTTP 403` 是访问被拒，`HTTP 522` 是上游连接超时，`RATE_LIMIT` 是 HTTP 429；不把它们当作可以反复重试的浏览器验证。`TIMEOUT` 为客户端超时，`NETWORK` 为其他网络异常。
- `CHALLENGE` 表示验证仍未完成；`UNAVAILABLE` 为资源不可用，`INCONCLUSIVE` 为缺少多集样本，`FAIL` 为插件、样本或解析断言异常。LIBVIO、雪落、4k-av 的 getPlayinfo 用 sourceFailure 返回明确失败，其余接口抛错。

Node 节流巡检，插件请求不跟随重定向。macOS（需可用的 `/usr/bin/swift` 和图形会话）遇到有自动关闭选择器的验证时，每源最多打开一次临时 WKWebView。仅接受受阻请求同源、相同 UA 的验证，命中选择器后用临时 URLSession 请求本站，验证 Cookie 留在原生进程内，检查结束即销毁。命中选择器不等于通过，仍需重发原请求并完成后续检查。非 macOS、需人工输入或选择器未命中时不冒充成功。只运行审阅过的本地插件，`node:vm` 不是安全沙箱；不等同于 App 或真机播放验收。

维护先核对 HTML、form/input、筛选 href 和 API envelope；403 排障逐项比较请求头、表单参数、挑战特征与限频，不把“浏览器能开”直接归因于 TLS。默认 Accept 为中性 `*/*`，单站特需由插件声明。测试 mock 必须遵守生产 ABI，不能用 mock 容错证明宿主支持。
