<script setup lang="ts">
type Mapping = { match: string; type: 'contains' | 'exact' | 'regex'; localModel: string; enabled: boolean }

const { data: cfg, refresh } = await useFetch<any>('/api/config')
const form = reactive({
  anthropicUrl: cfg.value?.anthropicUrl ?? '',
  localUrl: cfg.value?.localUrl ?? '',
  localApiKey: '',
  clearKey: false,
  mappings: (cfg.value?.mappings ?? []) as Mapping[],
})
const hasKey = computed(() => !!cfg.value?.hasApiKey)
const showKey = ref(false)
const status = ref<{ ok: boolean; msg: string } | null>(null)
const localModels = ref<string[]>([])
const modelsError = ref('')

async function loadModels() {
  modelsError.value = ''
  const r = await $fetch<any>('/api/models')
  localModels.value = r.models
  if (r.error) modelsError.value = r.error
}

function addMapping() {
  form.mappings.push({ match: '', type: 'contains', localModel: localModels.value[0] ?? '', enabled: true })
}

async function save() {
  status.value = null
  try {
    const res = await $fetch<any>('/api/config', {
      method: 'PUT',
      body: {
        anthropicUrl: form.anthropicUrl,
        localUrl: form.localUrl,
        // omit => keep stored key
        localApiKey: form.clearKey ? '' : (form.localApiKey || undefined),
        mappings: form.mappings,
      },
    })
    cfg.value = res
    form.mappings = res.mappings
    form.localApiKey = ''; form.clearKey = false
    status.value = { ok: true, msg: 'Saved. Changes apply to the next request.' }
  } catch (e: any) {
    status.value = { ok: false, msg: e.data?.statusMessage || e.message }
  }
}

// ---- live log ----
const logs = ref<{ id: number; line: string; level: string }[]>([])
const logBox = ref<HTMLElement | null>(null)
let lastId = 0, timer: any
async function pollLogs() {
  try {
    const r = await $fetch<any>('/api/logs', { query: { since: lastId } })
    if (r.entries.length) {
      const el = logBox.value
      const atBottom = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 30
      logs.value.push(...r.entries)
      lastId = r.entries[r.entries.length - 1].id
      if (logs.value.length > 500) logs.value.splice(0, logs.value.length - 500)
      if (atBottom) nextTick(() => { if (logBox.value) logBox.value.scrollTop = logBox.value.scrollHeight })
    }
  } catch {}
}
async function clearLog() {
  await $fetch('/api/logs', { method: 'DELETE' })
  logs.value = []
}
onMounted(() => { loadModels(); pollLogs(); timer = setInterval(pollLogs, 1000) })
onBeforeUnmount(() => clearInterval(timer))
</script>

<template>
  <main>
    <h1>Claude Proxy</h1>
    <p class="sub">Routes selected Claude models to a local LLM; everything else passes through to Anthropic.
      Point clients at <code>ANTHROPIC_BASE_URL=http://127.0.0.1:8787</code>.</p>

    <section>
      <h2>Endpoints</h2>
      <label>Anthropic URL
        <input v-model="form.anthropicUrl" placeholder="https://api.anthropic.com" />
      </label>
      <label>Local LLM URL
        <input v-model="form.localUrl" placeholder="http://127.0.0.1:1234" />
      </label>
      <label>Local API key
        <div class="row">
          <input v-model="form.localApiKey" :type="showKey ? 'text' : 'password'" autocomplete="off"
                 :disabled="form.clearKey"
                 :placeholder="hasKey ? '•••••• (saved — leave blank to keep)' : 'none set'" />
          <button type="button" class="ghost" @click="showKey = !showKey">{{ showKey ? 'Hide' : 'Show' }}</button>
        </div>
      </label>
      <label v-if="hasKey" class="check"><input type="checkbox" v-model="form.clearKey" /> Remove saved key</label>
    </section>

    <section>
      <div class="head">
        <h2>Model mappings</h2>
        <button type="button" class="ghost" @click="loadModels">Refresh local models</button>
      </div>
      <p class="hint">First enabled match wins, top to bottom. Matching is case-insensitive against the requested model name.</p>
      <p v-if="modelsError" class="err">Couldn't list local models: {{ modelsError }}</p>
      <datalist id="local-models"><option v-for="m in localModels" :key="m" :value="m" /></datalist>

      <table v-if="form.mappings.length">
        <thead><tr><th>On</th><th>Match</th><th>Original model</th><th>Local model</th><th></th></tr></thead>
        <tbody>
          <tr v-for="(m, i) in form.mappings" :key="i">
            <td><input type="checkbox" v-model="m.enabled" /></td>
            <td>
              <select v-model="m.type">
                <option value="contains">contains</option>
                <option value="exact">exact</option>
                <option value="regex">regex</option>
              </select>
            </td>
            <td><input v-model="m.match" placeholder="haiku or claude-3-5-haiku-.*" /></td>
            <td><input v-model="m.localModel" list="local-models" placeholder="local model id" /></td>
            <td class="actions">
              <button type="button" class="ghost" :disabled="i === 0"
                      @click="form.mappings.splice(i - 1, 2, form.mappings[i], form.mappings[i - 1])">↑</button>
              <button type="button" class="ghost" :disabled="i === form.mappings.length - 1"
                      @click="form.mappings.splice(i, 2, form.mappings[i + 1], form.mappings[i])">↓</button>
              <button type="button" class="ghost danger" @click="form.mappings.splice(i, 1)">✕</button>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-else class="hint">No mappings — all traffic goes to Anthropic.</p>
      <button type="button" class="ghost" @click="addMapping">+ Add mapping</button>
    </section>

    <div class="footer">
      <button type="button" @click="save">Save</button>
      <button type="button" class="ghost" @click="refresh()">Reset</button>
      <span v-if="status" :class="status.ok ? 'ok' : 'err'">{{ status.msg }}</span>
    </div>

    <section>
      <div class="head">
        <h2>Log</h2>
        <button type="button" class="ghost" @click="clearLog">Clear</button>
      </div>
      <div ref="logBox" class="log">
        <div v-if="!logs.length" class="hint">No requests yet.</div>
        <div v-for="l in logs" :key="l.id" :class="{ err: l.level === 'error' }">{{ l.line }}</div>
      </div>
    </section>
  </main>
</template>

<style>
:root { color-scheme: light dark; --bd: #8884; --ac: #d97757; }
body { font: 15px/1.5 system-ui, sans-serif; margin: 0; }
main { max-width: 860px; margin: 0 auto; padding: 24px 16px 64px; }
h1 { margin: 0 0 4px; } h2 { font-size: 1.1rem; margin: 0; }
.sub, .hint { opacity: .7; margin: 4px 0 12px; }
section { border: 1px solid var(--bd); border-radius: 10px; padding: 16px; margin: 20px 0; }
label { display: block; margin: 12px 0 0; font-weight: 600; }
label.check { font-weight: 400; }
input:not([type=checkbox]), select { width: 100%; box-sizing: border-box; padding: 7px 9px; margin-top: 4px;
  border: 1px solid var(--bd); border-radius: 6px; background: transparent; color: inherit; font: inherit; }
.row { display: flex; gap: 8px; align-items: flex-end; } .row input { flex: 1; }
.head { display: flex; justify-content: space-between; align-items: center; }
table { width: 100%; border-collapse: collapse; margin: 8px 0 12px; }
th { text-align: left; font-size: .8rem; opacity: .7; padding: 4px; }
td { padding: 3px 4px; } td input:not([type=checkbox]), td select { margin: 0; }
.actions { white-space: nowrap; }
button { background: var(--ac); color: #fff; border: 0; border-radius: 6px; padding: 8px 16px; font: inherit; cursor: pointer; }
button.ghost { background: transparent; color: inherit; border: 1px solid var(--bd); padding: 6px 10px; }
button.danger:hover { color: #d33; } button:disabled { opacity: .35; cursor: default; }
.footer { display: flex; gap: 10px; align-items: center; }
.ok { color: #2a9d4b; } .err { color: #d33; }
.log { margin-top: 10px; height: 260px; overflow: auto; background: #0002; border-radius: 6px; padding: 8px 10px;
  font: 12.5px/1.5 ui-monospace, Consolas, monospace; white-space: pre-wrap; word-break: break-all; }
code { background: #8883; padding: 1px 5px; border-radius: 4px; }
</style>
