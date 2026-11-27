export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const cfg = sanitize(body, await getConfig())
  for (const m of cfg.mappings) {
    if (m.type === 'regex') {
      try { new RegExp(m.match) } catch { throw createError({ statusCode: 400, statusMessage: `Invalid regex: ${m.match}` }) }
    }
  }
  await saveConfig(cfg)
  const { localApiKey, ...rest } = cfg
  return { ...rest, hasApiKey: !!localApiKey }
})
