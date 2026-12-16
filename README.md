# kplayer-site

`sources/subscription.json` 和 `sources/*.js` 是自建订阅的唯一维护版本。使用 Node.js 22，在仓库根目录执行 `npm ci` 后运行 `npm test`（离线）、`npm run check`（在线全量，单源如 `npm run check -- libvio`）或 `npm run verify`（比对线上版本）。浏览器验证需 macOS、Swift 和图形会话。详见[插件维护](_tests/maintenance.md)。