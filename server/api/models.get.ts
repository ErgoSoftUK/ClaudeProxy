// Lists models available on the local server, to help fill in the mapping UI.
export default defineEventHandler(async () => {
  const cfg = await getConfig()
  const headers: Record<string, string> = {}
  if (cfg.localApiKey) headers.authorization = `Bearer ${cfg.localApiKey}`
  try {
    const r = await fetch(`${cfg.localUrl}/v1/models`, { headers, signal: AbortSignal.timeout(5000) })
    const j: any = await r.json()
    return { models: (j.data ?? []).map((m: any) => m.id) as string[] }
  } catch (e: any) {
    return { models: [], error: e.cause?.message || e.message }
  }
})
