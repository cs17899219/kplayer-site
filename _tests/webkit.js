import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const helper = fileURLToPath(new URL('./webkit.swift', import.meta.url));

// 每源一个临时会话。插件依次请求，浏览器 Cookie 始终留在原生进程。
export async function openWebKit(url, ua, selector) {
  if (process.platform !== 'darwin') return null;
  const child = spawn('/usr/bin/swift', [helper], { stdio: ['pipe', 'pipe', 'ignore'] });
  const replies = createInterface({ input: child.stdout, crlfDelay: Infinity })[Symbol.asyncIterator]();
  const close = () => child.kill();
  child.on('error', () => child.stdout.destroy());
  child.stdin.on('error', close);

  async function exchange(message, signal) {
    signal.throwIfAborted();
    signal.addEventListener('abort', close, { once: true });
    try {
      child.stdin.write(`${JSON.stringify(message)}\n`);
      const { value, done } = await replies.next();
      signal.throwIfAborted();
      if (done) throw new Error('WebKit 会话中断');
      const reply = JSON.parse(value);
      if (reply.timeout) throw new DOMException('WebKit 请求超时', 'TimeoutError');
      return reply;
    } finally {
      signal.removeEventListener('abort', close);
    }
  }

  try {
    const result = await exchange({ url, ua, selector }, AbortSignal.timeout(40000));
    if (!result.ready) {
      throw Object.assign(new Error('WebKit 未完成验证'), { statusCode: result.status });
    }
  } catch (error) {
    close();
    throw error;
  }

  return {
    close,
    async request(target, { method, headers, body, signal }) {
      const { status, data, challenge } = await exchange({
        url: target.href, method, headers: Object.fromEntries(headers), body: body?.toString(),
      }, signal);
      return new Response([204, 205, 304].includes(status) ? null : data, {
        status, headers: challenge ? { 'cf-mitigated': 'challenge' } : {},
      });
    },
  };
}
