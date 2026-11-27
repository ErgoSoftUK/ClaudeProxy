export interface LogEntry { id: number; line: string; level: 'info' | 'error' }

const MAX = 500
const entries: LogEntry[] = []
let nextId = 1

/** Writes to the console and keeps a copy in a ring buffer for the UI. */
export function log(line: string, level: 'info' | 'error' = 'info') {
  (level === 'error' ? console.error : console.log)(line)
  entries.push({ id: nextId++, line, level })
  if (entries.length > MAX) entries.shift()
}

export const getLogs = (since = 0) => entries.filter(e => e.id > since)
export const clearLogs = () => { entries.length = 0 }
