const appleHlsUrl = 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_ts/master.m3u8';
const bunnyMp4Url = 'https://cdn.jsdelivr.net/npm/big-buck-bunny-1080p@0.0.6/video.mp4';
const bunnyHlsUrl = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
const email = 'kplayer.support@uemind.com';

const common = {
  en: { privacy: 'Privacy', terms: 'Terms', support: 'Support', sources: 'Source format', demo: 'Review demo', language: 'Language', copyUrl: 'Copy URL', copied: 'Copied', updated: 'Effective: 4 August 2026' },
  'zh-Hans': { privacy: '隐私政策', terms: '用户协议', support: '支持', sources: '源格式说明', demo: '审核演示', language: '语言', copyUrl: '复制 URL', copied: '已复制', updated: '生效日期：2026 年 8 月 4 日' },
  'zh-Hant': { privacy: '隱私政策', terms: '使用者協議', support: '支援', sources: '來源格式說明', demo: '審核展示', language: '語言', copyUrl: '複製 URL', copied: '已複製', updated: '生效日期：2026 年 8 月 4 日' },
  'es-MX': { privacy: 'Privacidad', terms: 'Términos', support: 'Soporte', sources: 'Formato de fuentes', demo: 'Demostración para revisión', language: 'Idioma', copyUrl: 'Copiar URL', copied: 'Copiado', updated: 'Vigente desde el 4 de agosto de 2026' },
};

function demoLink(label, url) {
  return `<a class="button" href="${url}">${label}</a><button class="button copy-url" type="button" data-copy="${url}"></button><p><code>${url}</code></p>`;
}

function openSourcePage({ title, lead, media, match, project, dependencies, licenses, scripts, apple, ios, help, contact }) {
  const upstream = 'https://github.com/media-kit/libmpv-darwin-build';
  const sentry = 'sentry-cocoa-9.37.0';
  return [title, lead, [
    [media, `<strong>libmpv-darwin-build v0.7.3</strong> · iOS video-default<br>
      ${match}
      <span class="source-links"><a class="button" href="${upstream}/tree/v0.7.3">${project}</a>
        <a href="${upstream}/blob/v0.7.3/packages.lock.nix">${dependencies}</a></span>
      <span class="components">FFmpeg 6.0 (LGPLv3+) · mpv 0.36.0, FriBidi 1.0.13, uchardet 0.0.8 (LGPLv2.1+)</span>
      <a href="media.txt">${licenses}</a> · <a href="shims.txt">${scripts}</a>`],
    [apple, `<a href="https://github.com/getsentry/sentry-cocoa/tree/9.37.0/Sources/SentryCrash/Recording/Tools">Sentry Cocoa 9.37.0</a> · <a href="apple.txt">${ios}</a>
      <span class="source-links"><a download href="${sentry}/SentryCrashObjCApple.h">SentryCrashObjCApple.h</a>
        <a download href="${sentry}/SentryCrashMach-O.c">SentryCrashMach-O.c</a></span>`],
    [help, `${contact}<br><a href="mailto:${email}">${email}</a>`],
  ]];
}

const pages = {
  openSource: {
    en: openSourcePage({
      title: 'Open-source components',
      lead: 'Explore the third-party components in Kplayer for iOS, their licenses and links to their source code.',
      media: 'Playback libraries',
      match: 'Check the build in Kplayer under About → Open Source Licenses → FFmpeg 6.0.',
      project: 'View build project on GitHub',
      dependencies: 'Library versions and source links',
      licenses: 'Playback library licenses',
      scripts: 'JavaScript licenses',
      apple: 'Apple source code in SentryCrash',
      ios: 'APSL 2.0 and other iOS notices',
      help: 'Need help with a component?',
      contact: 'For help finding source code or using a modified library, email us with your Kplayer version, the library name and your question. Leave out playback links, cookies and credentials.',
    }),
    'zh-Hans': openSourcePage({
      title: '开源组件与许可',
      lead: '查看 iOS 版 Kplayer 使用的第三方组件、许可和源码链接。',
      media: '播放组件',
      match: '打开 Kplayer 的「关于 → 开源许可证 → FFmpeg 6.0」即可核对版本号。',
      project: '在 GitHub 查看构建项目',
      dependencies: '组件版本与源码地址',
      licenses: '播放组件许可',
      scripts: 'JavaScript 组件许可',
      apple: 'SentryCrash 中的 Apple 源码',
      ios: 'APSL 2.0 与其他 iOS 许可声明',
      help: '需要协助？',
      contact: '查找源码或使用修改后的组件时如需帮助，请来信说明 Kplayer 版本、组件名称和遇到的问题。请勿发送播放链接、Cookie 或登录凭据。',
    }),
    'zh-Hant': openSourcePage({
      title: '開源元件與授權條款',
      lead: '查看 iOS 版 Kplayer 使用的第三方元件、授權條款和原始碼連結。',
      media: '播放元件',
      match: '開啟 Kplayer 的「關於 → 開源授權條款 → FFmpeg 6.0」即可核對版本號碼。',
      project: '在 GitHub 查看建置專案',
      dependencies: '元件版本與原始碼連結',
      licenses: '播放元件授權條款',
      scripts: 'JavaScript 元件授權條款',
      apple: 'SentryCrash 中的 Apple 原始碼',
      ios: 'APSL 2.0 與其他 iOS 授權聲明',
      help: '需要協助？',
      contact: '查找原始碼或使用修改後的元件時如需協助，請來信說明 Kplayer 版本、元件名稱和遇到的問題。請勿傳送播放連結、Cookie 或登入憑證。',
    }),
    'es-MX': openSourcePage({
      title: 'Componentes de código abierto',
      lead: 'Consulta los componentes de terceros de Kplayer para iOS, sus licencias y los enlaces al código fuente.',
      media: 'Bibliotecas de reproducción',
      match: 'Para verificar la versión en Kplayer, abre Acerca de → Licencias de código abierto → FFmpeg 6.0.',
      project: 'Ver el proyecto de compilación en GitHub',
      dependencies: 'Versiones y enlaces al código fuente',
      licenses: 'Licencias de las bibliotecas',
      scripts: 'Licencias de JavaScript',
      apple: 'Código fuente de Apple en SentryCrash',
      ios: 'APSL 2.0 y otros avisos de iOS',
      help: '¿Necesitas ayuda?',
      contact: 'Si necesitas ayuda para encontrar el código fuente o usar una versión modificada, envíanos tu pregunta, tu versión de Kplayer y el nombre de la biblioteca. No envíes enlaces de reproducción, cookies ni credenciales.',
    }),
  },
  privacy: {
    en: ['Privacy Policy', 'Kplayer is a player tool. It does not provide, index, or sell video content.', [['Information stored on your device', 'Sources you add, domain-scoped cookies, playback history, preferences, and offline downloads are stored locally so the app can work. You can remove them in the app.'], ['Crash diagnostics', 'Kplayer uses Sentry to receive crash diagnostics such as error and stack-trace information, app and device context. Before reporting, Kplayer removes URL parameters and headers from events and breadcrumbs. Kplayer does not send account identities, source credentials, or copied diagnostics to Sentry. Sentry processes reports under its own privacy policy.'], ['Your choices and contact', 'You may remove sources, downloads, and local app data at any time. For privacy questions, contact <a href="mailto:kplayer.support@uemind.com">kplayer.support@uemind.com</a>.']]],
    'zh-Hans': ['隐私政策', 'Kplayer 是播放器工具，不提供、不索引、也不销售视频内容。', [['设备本地存储的信息', '您添加的源、按域名隔离的 cookie、播放记录、偏好设置和离线下载仅存储在设备上，用于让 App 正常工作。您可在 App 内删除这些数据。'], ['崩溃诊断', 'Kplayer 使用 Sentry 接收崩溃诊断，例如错误、堆栈信息、App 与设备上下文。上报前，Kplayer 会从事件和面包屑中移除 URL 参数及请求头。Kplayer 不向 Sentry 发送账号身份、源凭据或复制的诊断信息。Sentry 按其隐私政策处理报告。'], ['您的选择与联系', '您可随时删除源、下载内容和本地 App 数据。如有隐私问题，请联系 <a href="mailto:kplayer.support@uemind.com">kplayer.support@uemind.com</a>。']]],
    'zh-Hant': ['隱私政策', 'Kplayer 是播放器工具，不提供、不索引、也不銷售影片內容。', [['裝置本機儲存的資訊', '您新增的來源、按網域隔離的 cookie、播放紀錄、偏好設定及離線下載只會儲存在裝置上，以讓 App 正常運作。您可在 App 內刪除這些資料。'], ['崩潰診斷', 'Kplayer 使用 Sentry 接收崩潰診斷，例如錯誤、堆疊資訊、App 與裝置內容。上傳前，Kplayer 會從事件和麵包屑中移除 URL 參數及要求標頭。Kplayer 不會向 Sentry 傳送帳號身分、來源憑證或複製的診斷資訊。Sentry 依其隱私政策處理報告。'], ['您的選擇與聯絡方式', '您可隨時刪除來源、下載內容及本機 App 資料。如有隱私問題，請聯絡 <a href="mailto:kplayer.support@uemind.com">kplayer.support@uemind.com</a>。']]],
    'es-MX': ['Política de privacidad', 'Kplayer es una herramienta de reproducción. No proporciona, indexa ni vende contenido de video.', [['Información guardada en tu dispositivo', 'Las fuentes que agregas, las cookies aisladas por dominio, el historial de reproducción, las preferencias y las descargas sin conexión se guardan localmente para que la app funcione. Puedes eliminarlos en la app.'], ['Diagnósticos de fallos', 'Kplayer usa Sentry para recibir diagnósticos de fallos, como errores, trazas de pila y contexto de la app y del dispositivo. Antes de enviar un reporte, Kplayer elimina los parámetros de URL y los encabezados de los eventos y breadcrumbs. Kplayer no envía identidades de cuenta, credenciales de fuentes ni diagnósticos copiados a Sentry. Sentry procesa los reportes conforme a su propia política de privacidad.'], ['Tus opciones y contacto', 'Puedes eliminar fuentes, descargas y datos locales de la app en cualquier momento. Para preguntas de privacidad, escribe a <a href="mailto:kplayer.support@uemind.com">kplayer.support@uemind.com</a>.']]],
  },
  terms: {
    en: ['Terms of Service', 'These terms describe use of Kplayer, a tool for playing media you are authorized to access.', [['Your responsibility', 'You are responsible for the legality of every source you add and every item you cache or download. You must have the rights or authorization required to access and use that content.'], ['Tool-only role', 'Kplayer does not provide, host, index, curate, or intervene in copyrighted content from user-added sources. Sources and their responses are supplied by you or third parties, not by Kplayer.'], ['Offline downloads', 'Offline downloads are for content you are authorized to access. You remain responsible for their storage, sharing, and deletion. Contact <a href="mailto:kplayer.support@uemind.com">kplayer.support@uemind.com</a> with questions.']]],
    'zh-Hans': ['用户协议', '本协议说明如何使用 Kplayer：一个用于播放您有权访问媒体的工具。', [['您的责任', '您需对每个添加的源以及每项缓存或下载内容的合法性负责。您必须拥有访问和使用该内容所需的权利或授权。'], ['纯工具定位', 'Kplayer 不提供、托管、索引、策划或介入用户添加源中的受版权保护内容。源及其响应由您或第三方提供，而非 Kplayer。'], ['离线下载', '离线下载仅限于您有权访问的内容。您仍需对其存储、分享和删除负责。如有问题，请联系 <a href="mailto:kplayer.support@uemind.com">kplayer.support@uemind.com</a>。']]],
    'zh-Hant': ['使用者協議', '本協議說明如何使用 Kplayer：一個播放您有權存取媒體的工具。', [['您的責任', '您須對每個新增的來源及每項快取或下載內容的合法性負責。您必須擁有存取及使用該內容所需的權利或授權。'], ['純工具定位', 'Kplayer 不提供、代管、索引、策劃或介入使用者新增來源中的受著作權保護內容。來源及其回應由您或第三方提供，而非 Kplayer。'], ['離線下載', '離線下載僅限於您有權存取的內容。您仍須對其儲存、分享及刪除負責。如有問題，請聯絡 <a href="mailto:kplayer.support@uemind.com">kplayer.support@uemind.com</a>。']]],
    'es-MX': ['Términos de servicio', 'Estos términos describen el uso de Kplayer, una herramienta para reproducir medios a los que estás autorizado a acceder.', [['Tu responsabilidad', 'Eres responsable de la legalidad de cada fuente que agregues y de cada elemento que almacenes o descargues. Debes tener los derechos o la autorización necesarios para acceder y usar ese contenido.'], ['Rol de herramienta', 'Kplayer no proporciona, aloja, indexa, selecciona ni interviene en contenido protegido por derechos de autor de fuentes agregadas por usuarios. Las fuentes y sus respuestas las proporcionas tú o terceros, no Kplayer.'], ['Descargas sin conexión', 'Las descargas sin conexión son solo para contenido al que estás autorizado a acceder. Sigues siendo responsable de almacenarlo, compartirlo y eliminarlo. Escribe a <a href="mailto:kplayer.support@uemind.com">kplayer.support@uemind.com</a> si tienes preguntas.']]],
  },
  support: {
    en: ['Kplayer Support', 'Kplayer is a player tool. Start with a video link, then add your own sources only when needed.', [['Play a video link', 'Use the direct-play entry and paste an <code>http</code> or <code>https</code> MP4 or HLS URL. Kplayer rejects unsupported URL schemes.'], ['Sources and subscriptions', 'You may add a source manually or import a subscription you are authorized to use. See the <a href="/docs/sources/">source format guide</a>; it explains the format only and does not list content sites.'], ['Contact', 'For support, email <a href="mailto:kplayer.support@uemind.com">kplayer.support@uemind.com</a>. Include the app version and a description of the issue. Do not send cookies, tokens, or source credentials.']]],
    'zh-Hans': ['Kplayer 支持', 'Kplayer 是播放器工具。请先使用视频链接直放；仅在需要时添加自有源。', [['播放视频链接', '使用直放入口粘贴 <code>http</code> 或 <code>https</code> 的 MP4 或 HLS URL。Kplayer 会拒绝不支持的 URL 协议。'], ['源与订阅', '您可以手动添加有权使用的源，或导入有权使用的订阅。请参阅<a href="/docs/sources/">源格式说明</a>；该页面只说明格式，不列出内容站点。'], ['联系', '如需支持，请发送邮件至 <a href="mailto:kplayer.support@uemind.com">kplayer.support@uemind.com</a>。请附上 App 版本与问题描述；不要发送 cookie、token 或源凭据。']]],
    'zh-Hant': ['Kplayer 支援', 'Kplayer 是播放器工具。請先使用影片連結直放；僅在需要時新增自有來源。', [['播放影片連結', '使用直放入口貼上 <code>http</code> 或 <code>https</code> 的 MP4 或 HLS URL。Kplayer 會拒絕不支援的 URL 通訊協定。'], ['來源與訂閱', '您可以手動新增有權使用的來源，或匯入有權使用的訂閱。請參閱<a href="/docs/sources/">來源格式說明</a>；該頁面只說明格式，不列出內容站點。'], ['聯絡方式', '如需支援，請寄信至 <a href="mailto:kplayer.support@uemind.com">kplayer.support@uemind.com</a>。請附上 App 版本與問題描述；請勿傳送 cookie、token 或來源憑證。']]],
    'es-MX': ['Soporte de Kplayer', 'Kplayer es una herramienta de reproducción. Empieza con un enlace de video y agrega tus propias fuentes solo cuando sea necesario.', [['Reproducir un enlace de video', 'Usa la entrada de reproducción directa y pega una URL MP4 o HLS <code>http</code> o <code>https</code>. Kplayer rechaza esquemas de URL no compatibles.'], ['Fuentes y suscripciones', 'Puedes agregar manualmente una fuente que estés autorizado a usar o importar una suscripción autorizada. Consulta la <a href="/docs/sources/">guía de formato de fuentes</a>; solo explica el formato y no enumera sitios de contenido.'], ['Contacto', 'Para soporte, escribe a <a href="mailto:kplayer.support@uemind.com">kplayer.support@uemind.com</a>. Incluye la versión de la app y una descripción del problema. No envíes cookies, tokens ni credenciales de fuentes.']]],
  },
  sources: {
    en: ['Source Format Guide', 'This guide describes supported source configuration formats. It does not provide or recommend content sites.', [['CMS source', 'A CMS source uses its API URL. Example: <code>https://example.invalid/api.php/provide/vod/</code>.'], ['Scripted source', 'A scripted source has a source API identifier and an <code>ext</code> URL for its JavaScript runtime. Add only code and endpoints you are authorized to use.'], ['Responsibility', 'Sources can make network requests, including to local network media services such as a NAS. Review a source before adding it and keep credentials out of shared diagnostics.']]],
    'zh-Hans': ['源格式说明', '本说明介绍支持的源配置格式，不提供或推荐内容站点。', [['CMS 源', 'CMS 源使用其 API URL。例如：<code>https://example.invalid/api.php/provide/vod/</code>。'], ['脚本源', '脚本源包含源 API 标识，以及其 JavaScript 运行时的 <code>ext</code> URL。仅添加您有权使用的代码和端点。'], ['责任', '源可发起网络请求，包括访问 NAS 等局域网媒体服务。添加前请审查源，并避免在共享诊断中包含凭据。']]],
    'zh-Hant': ['來源格式說明', '本說明介紹支援的來源設定格式，不提供或推薦內容網站。', [['CMS 來源', 'CMS 來源使用其 API URL。例如：<code>https://example.invalid/api.php/provide/vod/</code>。'], ['指令碼來源', '指令碼來源包含來源 API 識別碼，以及其 JavaScript 執行階段的 <code>ext</code> URL。僅新增您有權使用的程式碼及端點。'], ['責任', '來源可發起網路要求，包括存取 NAS 等區域網路媒體服務。新增前請審查來源，並避免在分享的診斷中包含憑證。']]],
    'es-MX': ['Guía de formato de fuentes', 'Esta guía describe los formatos de configuración de fuentes compatibles. No proporciona ni recomienda sitios de contenido.', [['Fuente CMS', 'Una fuente CMS usa su URL de API. Ejemplo: <code>https://example.invalid/api.php/provide/vod/</code>.'], ['Fuente con script', 'Una fuente con script tiene un identificador de API y una URL <code>ext</code> para su entorno de JavaScript. Agrega solo código y puntos de acceso que estés autorizado a usar.'], ['Responsabilidad', 'Las fuentes pueden realizar solicitudes de red, incluso a servicios multimedia de red local como un NAS. Revisa una fuente antes de agregarla y no incluyas credenciales en diagnósticos compartidos.']]],
  },
  demo: {
    en: ['App Review Demo', 'Choose any of these public streams for Kplayer direct-play review; delivery can vary by network.', [['Direct-play URLs', `${demoLink('Apple HLS sample', appleHlsUrl)}${demoLink('Big Buck Bunny MP4', bunnyMp4Url)}${demoLink('Big Buck Bunny adaptive HLS', bunnyHlsUrl)}`], ['Review path', 'Open Kplayer → choose Play Video Link → paste any URL above → Play. Choose the stream that works best on the review network.'], ['Source and attribution', 'Big Buck Bunny is licensed under Creative Commons Attribution 3.0 by Blender Foundation. All samples are externally hosted; Kplayer does not provide their content.']]],
    'zh-Hans': ['App 审核演示', '此页面提供多个公开流，用于审核 Kplayer 的 URL 直放功能；交付速度可能因网络而异。', [['直放 URL', `${demoLink('Apple HLS 样例', appleHlsUrl)}${demoLink('Big Buck Bunny MP4', bunnyMp4Url)}${demoLink('Big Buck Bunny 自适应 HLS', bunnyHlsUrl)}`], ['审核路径', '打开 Kplayer → 选择“播放视频链接”→ 粘贴任一上方 URL → 播放。请根据审核网络选择最流畅的流。'], ['来源与署名', 'Big Buck Bunny 由 Blender Foundation 以 Creative Commons Attribution 3.0 许可发布。所有样例均由第三方托管；Kplayer 不提供其内容。']]],
    'zh-Hant': ['App 審核展示', '此頁面提供多個公開串流，用於審核 Kplayer 的 URL 直放功能；傳輸速度可能因網路而異。', [['直放 URL', `${demoLink('Apple HLS 範例', appleHlsUrl)}${demoLink('Big Buck Bunny MP4', bunnyMp4Url)}${demoLink('Big Buck Bunny 自適應 HLS', bunnyHlsUrl)}`], ['審核路徑', '開啟 Kplayer → 選擇「播放影片連結」→ 貼上任一上方 URL → 播放。請依審核網路選擇最流暢的串流。'], ['來源與署名', 'Big Buck Bunny 由 Blender Foundation 以 Creative Commons Attribution 3.0 授權發布。所有範例均由第三方代管；Kplayer 不提供其內容。']]],
    'es-MX': ['Demostración para revisión de la app', 'Elige cualquiera de estas transmisiones públicas para revisar la reproducción directa por URL de Kplayer; la entrega puede variar según la red.', [['URL de reproducción directa', `${demoLink('Muestra HLS de Apple', appleHlsUrl)}${demoLink('MP4 de Big Buck Bunny', bunnyMp4Url)}${demoLink('HLS adaptativo de Big Buck Bunny', bunnyHlsUrl)}`], ['Ruta de revisión', 'Abre Kplayer → elige Reproducir enlace de video → pega cualquiera de las URL anteriores → Reproducir. Elige la transmisión que mejor funcione en la red de revisión.'], ['Fuente y atribución', 'Big Buck Bunny está bajo Creative Commons Attribution 3.0 de Blender Foundation. Todas las muestras se alojan externamente; Kplayer no proporciona su contenido.']]],
  },
};

function locale() {
  try {
    const stored = localStorage.getItem('kplayer-language');
    if (stored && Object.hasOwn(common, stored)) return stored;
  } catch (_) {} // The browser may block storage.
  const preferred = navigator.languages || [navigator.language];
  if (preferred.some((value) => /^zh-(tw|hk|mo|hant)/i.test(value))) return 'zh-Hant';
  if (preferred.some((value) => /^zh/i.test(value))) return 'zh-Hans';
  if (preferred.some((value) => /^es/i.test(value))) return 'es-MX';
  return 'en';
}

function render(selected) {
  const page = document.body.dataset.page;
  const labels = common[selected];
  const [title, lead, sections] = pages[page][selected];
  document.documentElement.lang = selected;
  document.title = `${title} · Kplayer`;
  document.querySelector('header').innerHTML = `<div class="header-inner"><a class="brand" href="/support/">Kplayer</a><nav><a href="/privacy/">${labels.privacy}</a><a href="/terms/">${labels.terms}</a><a href="/support/">${labels.support}</a><a href="/docs/sources/">${labels.sources}</a><a href="/demo/">${labels.demo}</a></nav><label><span class="sr-only">${labels.language}</span><select id="language"><option value="en">English</option><option value="zh-Hans">简体中文</option><option value="zh-Hant">繁體中文</option><option value="es-MX">Español (México)</option></select></label></div>`;
  const [sourceTitle, sourceLead] = pages.openSource[selected];
  const sourceLink = page === 'support' || page === 'terms'
    ? `<aside class="card source-link"><h2><a href="/open-source/">${sourceTitle}</a></h2><p>${sourceLead}</p></aside>`
    : '';
  const date = page === 'openSource' ? '' : `<small>${labels.updated}</small>`;
  document.querySelector('#content').innerHTML = `<h1>${title}</h1><p class="lead">${lead}</p>${sections.map(([heading, body]) => `<section class="card"><h2>${heading}</h2><p>${body}</p></section>`).join('')}${date}${sourceLink}`;
  document.querySelector('footer').innerHTML = `© Kplayer · <a href="mailto:${email}">${email}</a>`;
  document.querySelectorAll('.copy-url').forEach((button) => {
    button.textContent = labels.copyUrl;
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(button.dataset.copy);
        button.textContent = labels.copied;
        setTimeout(() => { button.textContent = labels.copyUrl; }, 1500);
      } catch (_) {}
    });
  });
  const select = document.querySelector('#language');
  select.value = selected;
  select.addEventListener('change', () => {
    try { localStorage.setItem('kplayer-language', select.value); } catch (_) {}
    render(select.value);
  });
}

render(locale());
