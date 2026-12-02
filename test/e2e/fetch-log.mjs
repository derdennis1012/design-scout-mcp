// Preloaded into the server process (node --import) by the e2e run. Logs every outgoing fetch
// (start and end time, host, method, URL without query secrets) to the file in DS_FETCH_LOG,
// so the e2e can measure throttle gaps and count live requests.
import { appendFileSync } from 'node:fs';

const file = process.env.DS_FETCH_LOG;
if (file) {
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const base = { host: url.host, path: url.pathname, method: init?.method ?? 'GET' };
    appendFileSync(file, JSON.stringify({ ...base, ev: 'start', t: performance.timeOrigin + performance.now() }) + '\n');
    try {
      const res = await original(input, init);
      appendFileSync(file, JSON.stringify({ ...base, ev: 'end', t: performance.timeOrigin + performance.now(), status: res.status }) + '\n');
      return res;
    } catch (err) {
      appendFileSync(file, JSON.stringify({ ...base, ev: 'end', t: performance.timeOrigin + performance.now(), error: String(err) }) + '\n');
      throw err;
    }
  };
}
