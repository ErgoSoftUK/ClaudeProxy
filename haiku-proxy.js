// haiku-proxy.js
const http = require('http');
const ANTHROPIC = 'https://api.anthropic.com';
const LOCAL = 'http://172.27.240.1:1234';      // e.g. Ollama
const LOCAL_MODEL = 'qwen3.6-35b-a3b';        // whatever you run locally
// API key for the local LLM server. LOCAL_API_KEY env var overrides it; set to '' if none is needed.
const LOCAL_API_KEY = process.env.LOCAL_API_KEY ?? '';

const PORT = 8787;
let reqId = 0;
const ts = () => new Date().toLocaleTimeString();

http.createServer(async (req, res) => {
  const id = ++reqId, started = Date.now();
  const chunks = []; for await (const c of req) chunks.push(c);
  let body = Buffer.concat(chunks), target = ANTHROPIC, model = '-', routed = model;
  const headers = { ...req.headers };
  delete headers.host; delete headers['content-length'];

  if (req.method === 'POST' && req.url.startsWith('/v1/messages')) {
    try {
      const j = JSON.parse(body);
      model = routed = j.model || '-';
      if (/haiku/i.test(j.model || '')) {
        routed = LOCAL_MODEL;
        target = LOCAL; j.model = LOCAL_MODEL;
        body = Buffer.from(JSON.stringify(j));
        delete headers.authorization; delete headers['x-api-key']; // don't hand your token to the local box
        if (LOCAL_API_KEY) {                                         // send the local key both ways servers commonly expect
          headers.authorization = `Bearer ${LOCAL_API_KEY}`;
          headers['x-api-key'] = LOCAL_API_KEY;
        }
      }
    } catch {}
  }

  const where = target === LOCAL ? 'LOCAL    ' : 'ANTHROPIC';
  console.log(`[${ts()}] #${id} ${req.method} ${req.url}  ${model} -> ${where} ${routed}`);

  try {
    const r = await fetch(target + req.url, {
      method: req.method, headers, duplex: 'half',
      body: ['GET', 'HEAD'].includes(req.method) ? undefined : body,
    });
    const h = Object.fromEntries(r.headers);
    delete h['content-encoding']; delete h['content-length']; // fetch already decompressed it
    res.writeHead(r.status, h);
    if (r.body) for await (const c of r.body) res.write(c);
    res.end();
    console.log(`[${ts()}] #${id} <- ${r.status} from ${where.trim()} in ${Date.now() - started} ms`);
  } catch (e) {
    console.error(`[${ts()}] #${id} !! ${where.trim()} failed: ${e.cause?.message || e.message}`);
    res.writeHead(502); res.end(String(e));
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`haiku-proxy listening on http://127.0.0.1:${PORT}`);
  console.log(`  haiku models -> ${LOCAL} (${LOCAL_MODEL})${LOCAL_API_KEY ? ' [with API key]' : ''}`);
  console.log(`  everything else -> ${ANTHROPIC}`);
});