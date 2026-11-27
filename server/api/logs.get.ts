export default defineEventHandler((event) => {
  const since = Number(getQuery(event).since) || 0
  return { entries: getLogs(since) }
})
