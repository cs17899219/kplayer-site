# KPlayer Site

- `sources/subscription.json` 是自建订阅清单，`sources/*.js` 是直接发布的插件，也是唯一修复位置。不要在 App 仓库另存修补版或做双向同步。修改 JS 保持 ext URL 不变，变更地址会改变源身份。
- 插件机制、巡检和发布核对见 `_tests/maintenance.md`。宿主 ABI 在同级仓库 `kplayer/docs/reference/xptv-protocol.md`；原版快照仅供参考。不要随意刷新快照或 shim。
- Node.js 22，根目录首次执行 `npm ci`。改插件补离线样本并跑 `npm test`；`npm run check -- libvio` 巡检单源，`npm run check` 巡检全量。macOS 有 Swift 和图形会话时可用临时 WebKit 验证；遇限频停止重复探测，未完成验证、超时和无多集样本均不算通过。地址解析不代表真机播放成功。
- 订阅、网页和媒体地址均不可信。只运行已审阅的本地插件，不向 Node 或宿主注入远端脚本；浏览器验证仅用临时会话；不要记录或提交凭据、Cookie、完整签名 URL 或含敏感信息的响应。
- 保护已有修改。跨仓修改、提交、推送、部署须分别获得明确授权；推送 main 可能触发 GitHub Pages。发布后用 `npm run verify` 核对线上订阅和脚本，推送成功不等于已生效。
