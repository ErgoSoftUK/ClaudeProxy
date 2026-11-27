export default defineEventHandler(async () => {
  const { localApiKey, ...rest } = await getConfig()
  return { ...rest, hasApiKey: !!localApiKey } // never send the key back to the browser
})
