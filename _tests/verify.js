import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { base, readLocal, sources } from './subscription.js';

const sha256 = data => createHash('sha256').update(data).digest('hex');

// 只比较字节，不执行下载的脚本，也不跟随远端清单里的地址。
for (const file of ['subscription.json', ...sources.map(id => `${id}.js`)]) {
  try {
    const local = sha256(readLocal(file));
    const response = await fetch(base + file, {
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000),
    });
    assert.ok(response.status === 200, `HTTP ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    assert.ok(bytes.length, '线上文件为空');
    const online = sha256(bytes);
    const time = Date.parse(response.headers.get('last-modified'));
    const modified = Number.isFinite(time) ? ` ${new Date(time).toISOString()}` : '';
    if (local === online) {
      console.log('[PASS]', file, online + modified);
    } else {
      console.log('[DIFF]', file, `local=${local} online=${online}${modified}`);
      process.exitCode = 1;
    }
  } catch (error) {
    const problem = error instanceof assert.AssertionError ? error.message : '文件读取失败或网络异常';
    console.log('[FAIL]', file, problem);
    process.exitCode = 1;
  }
}
