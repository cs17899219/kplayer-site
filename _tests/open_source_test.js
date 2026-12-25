import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { load } from 'cheerio';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const script = new vm.Script(read('assets/site.js'));
const upstream = 'https://github.com/media-kit/libmpv-darwin-build';
const project = upstream + '/tree/v0.7.3';
const dependencies = upstream + '/blob/v0.7.3/packages.lock.nix';
const sentry = 'https://github.com/getsentry/sentry-cocoa/tree/9.37.0/Sources/SentryCrash/Recording/Tools';
const appleFiles = ['sentry-cocoa-9.37.0/SentryCrashMach-O.c', 'sentry-cocoa-9.37.0/SentryCrashObjCApple.h'];
const notices = ['apple.txt', 'media.txt', 'shims.txt'];
const directory = new URL('open-source/', root);

function page(path, language, localStorage = { getItem: () => null }) {
  const $ = load(read(`${path}/index.html`));
  if (!language) return $;
  const document = {
    body: { dataset: { page: $('body').attr('data-page') } },
    documentElement: {},
    querySelector: (key) => ({
      set innerHTML(html) { $(key).html(html); },
      addEventListener() {},
    }),
    querySelectorAll: () => [],
  };
  script.runInNewContext({ document, navigator: { languages: [language] }, localStorage });
  return $;
}

test('support and terms lead to the upstream project and licenses with or without JavaScript', () => {
  const expected = [project, dependencies, sentry, 'mailto:kplayer.support@uemind.com', ...notices, ...appleFiles].sort();
  for (const [locale, title] of [
    [null, 'Open-source components'], ['en-US', 'Open-source components'], ['zh-CN', '开源组件与许可'],
    ['zh-Hant-HK', '開源元件與授權條款'], ['es-MX', 'Componentes de código abierto'],
  ]) {
    for (const path of ['support', 'terms']) {
      assert.equal(page(path, locale)('a[href="/open-source/"]').text(), title);
    }
    const $ = page('open-source', locale);
    const links = (selector) => $(selector).map((_, a) => $(a).attr('href')).get().sort();
    assert.equal($('h1').text(), title);
    assert.deepEqual(links('main a'), expected);
    assert.deepEqual(links('a[download]'), appleFiles);
    assert.equal($('a.button').attr('href'), project);
    assert.match($('main').text(), /FFmpeg 6.0 \(LGPLv3\+\)/);
    assert.match($('main').text(), /APSL 2.0/);
    assert.doesNotMatch($('main').text(), /\bZIP\b|LOCAL-BUILD|SHA-256|压缩包|壓縮檔/i);
  }
});

test('the project link uses the browser language when site storage is blocked', () => {
  const $ = page('open-source', 'zh-CN', { getItem() { throw new Error('Storage blocked'); } });
  assert.equal($('h1').text(), '开源组件与许可');
  assert.equal($('a.button').text(), '在 GitHub 查看构建项目');
});

test('the site hosts notices and Apple source files without media archives or their checksums', () => {
  for (const href of [...notices, ...appleFiles]) assert.ok(read('open-source/' + href).trim(), href);
  const files = readdirSync(directory, { recursive: true });
  assert.deepEqual(files.filter((file) => /\.zip(?:\.sha256)?$/i.test(file)), []);
});
