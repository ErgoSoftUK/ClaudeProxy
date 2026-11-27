let reqId = 0
const ts = () => new Date().toLocaleTimeString()

export default defineEventHandler(async (event) => {
  const id = ++reqId, started = Date.now()
  const cfg = await getConfig()
  const req = event.node.req
  const method = req.method || 'GET'
  const url = req.url || '/'            // includes /v1/... and query string
  let body: Buffer | undefined = ['GET', 'HEAD'].includes(method) ? undefined : (await readRawBody(event, false)) as Buffer | undefined

  const headers: Record<string, string> = {}
  for (const [k, v] of Object.entries(req.headers)) {
    if (v == null || ['host', 'content-length', 'connection'].includes(k)) continue
    headers[k] = Array.isArray(v) ? v.join(', ') : v
  }

  let base = cfg.anthropicUrl, model = '-', routed = '-'
  if (method === 'POST' && url.startsWith('/v1/messages') && body) {
    try {
      const j = JSON.parse(body.toString('utf8'))
      model = routed = j.model || '-'
      const rule = cfg.mappings.find(m => matches(m, j.model || ''))
      if (rule) {
        const summary = (j.messages ?? []).map((m: any, i: number) =>
          `${i}:${m.role}[${Array.isArray(m.content) ? m.content.map((b: any) => b.type + (b.cache_control ? '+cc' : '')).join(',') : 'string'}]`).join(' ')
        log(`[${ts()}] #${id}   blocks ${summary}${j.system ? ' system:' + (Array.isArray(j.system) ? 'array' : 'string') : ''}${j.tools?.length ? ' tools:' + j.tools.length : ''}${j.thinking ? ' thinking' : ''}`)
        const changed = sanitizeForLocal(j)
        if (changed.length) log(`[${ts()}] #${id}   sanitized: ${changed.join(', ')}`)
        base = cfg.localUrl; routed = rule.localModel; j.model = rule.localModel
        body = Buffer.from(JSON.stringify(j))
        delete headers.authorization; delete headers['x-api-key'] // don't leak the Anthropic token locally
        if (cfg.localApiKey) {
          headers.authorization = `Bearer ${cfg.localApiKey}`
          headers['x-api-key'] = cfg.localApiKey
        }
      }
    } catch {}
  }

  const where = base === cfg.localUrl && base !== cfg.anthropicUrl ? 'LOCAL    ' : 'ANTHROPIC'
  log(`[${ts()}] #${id} ${method} ${url}  ${model} -> ${where} ${routed}`)

  try {
    const r = await fetch(base + url, { method, headers, body, duplex: 'half' } as any)
    if (r.status >= 400 && base === cfg.localUrl) {
      const text = await r.text()
      log(`[${ts()}] #${id} !! LOCAL error body: ${text.slice(0, 1000)}`, 'error')
      setResponseStatus(event, r.status)
      setResponseHeader(event, 'content-type', r.headers.get('content-type') || 'application/json')
      log(`[${ts()}] #${id} <- ${r.status} from LOCAL in ${Date.now() - started} ms`)
      return text
    }
    const h = Object.fromEntries(r.headers)
    delete h['content-encoding']; delete h['content-length'] // fetch already decompressed it
    event.node.res.writeHead(r.status, h)
    if (r.body) for await (const c of r.body as any) event.node.res.write(c)
    event.node.res.end()
    log(`[${ts()}] #${id} <- ${r.status} from ${where.trim()} in ${Date.now() - started} ms`)
  } catch (e: any) {
    log(`[${ts()}] #${id} !! ${where.trim()} failed: ${e.cause?.message || e.message}`, 'error')
    setResponseStatus(event, 502)
    return String(e)
  }
})
