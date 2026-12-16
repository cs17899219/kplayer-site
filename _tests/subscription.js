import assert from 'node:assert/strict';
import fs from 'node:fs';

export const base = 'https://kplayer.uemind.com/sources/';

export function readLocal(file) {
  assert.ok(/^(?:subscription\.json|[a-z0-9_-]+\.js)$/.test(file), '非法源文件名');
  const path = new URL(`../sources/${file}`, import.meta.url);
  assert.ok(fs.lstatSync(path).isFile(), '源必须是本地普通文件');
  const data = fs.readFileSync(path);
  assert.ok(data.length, '源文件为空');
  return data;
}

export function sourceIds({ sites }) {
  assert.ok(Array.isArray(sites) && sites.length, '订阅列表为空');
  const ids = sites.map(({ name, type, api, ext }) => {
    assert.ok(type === 3 && name?.trim() && api?.trim(), '应为有 name/api 的 JS 源');
    assert.ok(typeof ext === 'string' && ext.startsWith(base), '无效的本站脚本地址');
    const match = /^([a-z0-9_-]+)\.js$/.exec(ext.slice(base.length));
    assert.ok(match, '无效的本站脚本名');
    return match[1];
  });
  assert.equal(new Set(ids).size, ids.length, '订阅内脚本重复');
  return ids;
}

const subscription = readLocal('subscription.json');
let manifest;
try {
  manifest = JSON.parse(subscription);
} catch {
  throw new Error('subscription.json 不是有效的 JSON');
}
export const sources = sourceIds(manifest);
