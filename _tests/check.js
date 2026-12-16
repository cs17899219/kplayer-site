import { checkSource } from './live.js';
import { sources } from './subscription.js';

const [only, ...extra] = process.argv.slice(2);
if (extra.length || (only !== undefined && !sources.includes(only))) {
  console.error(`用法：npm run check -- [${sources.join('|')}]`);
  process.exit(2);
}

const selected = only ? [only] : sources;
let passed = 0;
for (const id of selected) {
  const { status, detail } = await checkSource(id);
  console.log(`[${status}]`, id, detail);
  if (status === 'PASS') passed++;
}
console.log(`通过 ${passed}/${selected.length}；只检查地址解析，不拉取媒体流。`);
if (passed !== selected.length) process.exitCode = 1;
