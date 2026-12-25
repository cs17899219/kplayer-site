# kplayer-site

`sources/subscription.json` 和 `sources/*.js` 是自建订阅的唯一维护版本。使用 Node.js 22，在仓库根目录执行 `npm ci` 后运行 `npm test`（离线）、`npm run check`（在线全量，单源如 `npm run check -- libvio`）或 `npm run verify`（比对线上版本）。浏览器验证需 macOS、Swift 和图形会话。详见[插件维护](_tests/maintenance.md)。

## iOS 开源组件

[支持页](support/)和[用户协议](terms/)均可进入[开源组件页](open-source/)。播放组件链接到对应版本的上游构建项目和依赖清单，本站不托管媒体源码压缩包。用户可通过支持邮箱寻求协助。

更新依赖时，同步核对四语页面和静态英文页的上游版本、SentryCrash 中的两份 Apple 源文件及 App 随包的三份许可正文。运行 `npm test` 离线检查入口、链接和本地文件。
