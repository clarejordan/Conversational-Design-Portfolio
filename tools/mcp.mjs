// Minimal, sequential MCP client for this demo. One local child, one mount.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { once } from 'node:events';

export async function withReader(bin, config, options, task) {
  const child = spawn(process.execPath, [bin, '--config', config], {
    ...options, stdio: ['pipe', 'pipe', 'inherit']
  });
  const exit = once(child, 'exit');
  const reader = createInterface({input: child.stdout, crlfDelay: Infinity});
  const stream = reader[Symbol.asyncIterator]();
  let seq = 0;
  const send = obj => child.stdin.write(JSON.stringify({jsonrpc:'2.0', ...obj}) + '\n');
  async function ask(method, params) {
    const id = ++seq;
    const alarm = setTimeout(() => child.kill(), 30000);
    try {
      send({id, method, params});
      while (true) {
        const line = await stream.next();
        if (line.done) throw new Error('MCP closed before replying to ' + method);
        const reply = JSON.parse(line.value);
        if (!Object.hasOwn(reply, 'id')) continue;
        if (reply.id !== id || reply.error || reply.result?.isError) {
          throw new Error('MCP failed for ' + method + ' — ' + line.value.slice(0,480));
        }
        return reply.result;
      }
    } finally { clearTimeout(alarm); }
  }
  try {
    const hello = await ask('initialize', {
      capabilities:{}, protocolVersion:'2025-11-25',
      clientInfo:{name:'repair-lab',version:'1.0.0'}
    });
    if (hello.serverInfo.name !== 'knolo') throw new Error('Expected Knolo MCP');
    send({method:'notifications/initialized'});
    return await task((name, args) => ask('tools/call', {name, arguments:args}));
  } finally {
    child.stdin.end();
    const alarm = setTimeout(() => child.kill(), 4000);
    try { await exit; }
    finally { clearTimeout(alarm); reader.close(); }
  }
}
