// Block types a standard Anthropic-compatible server understands.
const KNOWN = new Set(['text', 'image', 'document', 'tool_use', 'tool_result', 'thinking', 'redacted_thinking'])

function cleanBlock(b: any, notes: Set<string>): any | null {
  if (!b || typeof b !== 'object') return b
  const { cache_control, ...rest } = b
  if (cache_control) notes.add('cache_control')
  if (KNOWN.has(rest.type)) {
    // tool_result content can itself hold blocks
    if (rest.type === 'tool_result' && Array.isArray(rest.content)) {
      rest.content = rest.content.map((c: any) => cleanBlock(c, notes)).filter(Boolean)
    }
    return rest
  }
  // Unknown (client-specific) block: keep as text if it has any, else drop.
  if (typeof rest.text === 'string' && rest.text) { notes.add(`${rest.type}->text`); return { type: 'text', text: rest.text } }
  notes.add(`${rest.type}:dropped`)
  return null
}

/** Mutates the request body so strict local servers accept it. Returns notes on what changed. */
export function sanitizeForLocal(j: any): string[] {
  const notes = new Set<string>()
  if (Array.isArray(j.messages)) {
    for (const m of j.messages) {
      if (Array.isArray(m.content)) m.content = m.content.map((b: any) => cleanBlock(b, notes)).filter(Boolean)
    }
    j.messages = j.messages.filter((m: any) => !Array.isArray(m.content) || m.content.length)
  }
  if (Array.isArray(j.system)) j.system = j.system.map((b: any) => cleanBlock(b, notes)).filter(Boolean)
  return [...notes]
}
