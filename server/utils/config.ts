import { promises as fs } from 'node:fs'
import { dirname, resolve } from 'node:path'

export type MatchType = 'contains' | 'exact' | 'regex'
export interface Mapping { match: string; type: MatchType; localModel: string; enabled: boolean }
export interface ProxyConfig {
  anthropicUrl: string
  localUrl: string
  localApiKey: string
  mappings: Mapping[]
}

const FILE = resolve(process.env.PROXY_CONFIG || 'data/config.json')
const DEFAULTS: ProxyConfig = {
  anthropicUrl: 'https://api.anthropic.com',
  localUrl: 'http://127.0.0.1:1234',
  localApiKey: process.env.LOCAL_API_KEY ?? '',
  mappings: [],
}

let cache: ProxyConfig | null = null

export async function getConfig(): Promise<ProxyConfig> {
  if (cache) return cache
  try {
    cache = { ...DEFAULTS, ...JSON.parse(await fs.readFile(FILE, 'utf8')) }
  } catch {
    cache = { ...DEFAULTS }
  }
  return cache!
}

export async function saveConfig(cfg: ProxyConfig) {
  await fs.mkdir(dirname(FILE), { recursive: true })
  await fs.writeFile(FILE, JSON.stringify(cfg, null, 2))
  cache = cfg
}

export function matches(m: Mapping, model: string): boolean {
  if (!m.enabled || !m.match) return false
  switch (m.type) {
    case 'exact': return model.toLowerCase() === m.match.toLowerCase()
    case 'regex':
      try { return new RegExp(m.match, 'i').test(model) } catch { return false }
    default: return model.toLowerCase().includes(m.match.toLowerCase())
  }
}

const strip = (u: string) => u.trim().replace(/\/+$/, '')

export function sanitize(input: any, existing: ProxyConfig): ProxyConfig {
  const types: MatchType[] = ['contains', 'exact', 'regex']
  return {
    anthropicUrl: strip(String(input.anthropicUrl || existing.anthropicUrl)),
    localUrl: strip(String(input.localUrl || existing.localUrl)),
    // null/undefined = keep the stored key; string (even empty) = replace it
    localApiKey: typeof input.localApiKey === 'string' ? input.localApiKey : existing.localApiKey,
    mappings: (Array.isArray(input.mappings) ? input.mappings : []).map((m: any): Mapping => ({
      match: String(m.match ?? '').trim(),
      type: types.includes(m.type) ? m.type : 'contains',
      localModel: String(m.localModel ?? '').trim(),
      enabled: m.enabled !== false,
    })).filter((m: Mapping) => m.match && m.localModel),
  }
}
