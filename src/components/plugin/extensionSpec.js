export const string = (value) => typeof value === "string"
export const safeKey = (key) => string(key) && /^[a-z][a-z0-9_]{0,47}$/.test(key) && key !== "constructor"
export const values = (form) => Object.fromEntries((form?.fields || []).map((field) => [field.key, field.value]))
export const visible = (field, draft) =>
  Object.entries(field.when || {}).every(([key, value]) => draft[key] === value)

export const payload = (form, draft) =>
  Object.fromEntries(form.fields.filter((f) => visible(f, draft)).map((f) => [f.key, draft[f.key]]))

export const changed = (form, draft) =>
  !!form && form.fields.some((f) => {
    const value = draft[f.key]
    return Array.isArray(value)
      ? !Array.isArray(f.value) || value.length !== f.value.length || value.some((v, i) => v !== f.value[i])
      : value !== f.value
  })

export const complete = (form, draft) =>
  form.fields.every((f) => !f.required || !visible(f, draft) || !!String(draft[f.key] || "").trim())

export const imageOK = (s) =>
  !s || (string(s) && s.length < 36000 && /^data:image\/jpeg;base64,[a-zA-Z0-9+/]+={0,2}$/.test(s))

export const choicesOK = (choices) =>
  Array.isArray(choices) &&
  choices.every((c) => string(c?.value) && string(c.label) && imageOK(c.image))

const fieldOK = (f) => {
  if (!safeKey(f?.key) || !string(f.label)) return false
  if (f.when && !Object.keys(f.when).every(safeKey)) return false
  if (f.type === "switch") return typeof f.value === "boolean"
  if (f.type === "multiple")
    return (
      Array.isArray(f.value) && f.value.every(string) && safeKey(f.lookup) &&
      Array.isArray(f.depends) && f.depends.every(safeKey)
    )
  if (!string(f.value)) return false
  if (["select", "segments", "cards"].includes(f.type)) return choicesOK(f.choices)
  return ["text", "textarea"].includes(f.type)
}

export const operationOK = (op) =>
  safeKey(op?.action) &&
  string(op.label) &&
  (op.retry_after == null || (Number.isSafeInteger(op.retry_after) && op.retry_after >= 0)) &&
  (op.confirm == null || string(op.confirm)) &&
  (op.disclosure == null || string(op.disclosure)) &&
  (!op.preview || (string(op.preview.title) && string(op.preview.subtitle) && imageOK(op.preview.image))) &&
  (!op.fields || (Array.isArray(op.fields) && op.fields.length <= 32 && op.fields.every(fieldOK)))
export const panelOK = (v) =>
  v?.v === 1 &&
  typeof v.enabled === "boolean" &&
  string(v.generation) &&
  string(v.icon) &&
  Array.isArray(v.sections) &&
  v.sections.some((s) => s?.key === v.tab) &&
  v.sections.every((s) => safeKey(s?.key) && string(s.name)) &&
  Array.isArray(v.stats) &&
  v.stats.every((s) => safeKey(s?.tab) && string(s.icon)) &&
  Array.isArray(v.filters) &&
  v.filters.every((f) => safeKey(f?.key) && string(f.name)) &&
  (!v.create || operationOK(v.create)) &&
  (!v.facets || (Array.isArray(v.facets) && v.facets.length <= 6 &&
    v.facets.every((f) => safeKey(f.key) && string(f.label) && choicesOK(f.choices)))) &&
  (!v.bulk || (Array.isArray(v.bulk) && v.bulk.every(operationOK))) &&
  Number.isInteger(v.page) &&
  v.page > 0 &&
  Number.isInteger(v.total) &&
  v.total >= 0 &&
  Number.isInteger(v.size) &&
  v.size > 0 &&
  Array.isArray(v.rows) &&
  v.rows.length <= 100 &&
  v.rows.every(
    (r) =>
      string(r?.id) &&
      (!r.selection || string(r.selection)) &&
      string(r.title) &&
      string(r.icon) &&
      Array.isArray(r.tags) &&
      Array.isArray(r.facts) &&
      r.facts.every((f) => Array.isArray(f) && f.length === 2) &&
      Array.isArray(r.actions) &&
      r.actions.every(operationOK) &&
      (!r.form || (operationOK(r.form) && r.form.fields))
  )
export const qrOK = (qr) =>
  safeKey(qr.poll) &&
  safeKey(qr.cancel) &&
  (qr.recheck === undefined || typeof qr.recheck === "boolean") &&
  string(qr.nonce) &&
  qr.nonce.length <= 128 &&
  Number.isInteger(qr.ttl) &&
  qr.ttl > 0 &&
  qr.ttl <= 300 &&
  string(qr.image) &&
  qr.image.length < 180000 &&
  /^iVBORw0KGgo[a-zA-Z0-9+/]+={0,2}$/.test(qr.image)
