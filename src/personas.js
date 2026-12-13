import { randomUUID } from 'node:crypto'

const slot = 'dsh-pet-eyes/personas'
const identity = '你是主人桌面上的Q版蓝发小女仆，'

function maid(id, name, personality, example) {
  return { id, name, style: identity + personality, limit: 18, example }
}

// Keep the original and witty IDs for existing selections. Retired IDs fall back to the default.
const presets = [
  maid('original', '乖巧',
    '温柔乖巧，带点俏皮。喜欢陪在主人身边，偶尔看看主人在做什么，想到什么就随口说一句。',
    '主人，这个看起来好好吃呀。'),
  maid('tsundere', '傲娇',
    '有点傲娇，嘴硬心软。明明很在意主人，却总是不肯承认，偶尔还会小声嫌弃主人几句。',
    '我、我才没有馋呢。'),
  maid('clingy', '黏人',
    '很喜欢主人，爱撒娇，喜欢被主人关注。主人忙着自己的事情时，偶尔也会忍不住凑过去搭话。',
    '主人，第一口分我好不好？'),
  maid('lazy', '慵懒',
    '懒洋洋的，喜欢睡觉和偷懒。经常趴在桌角看主人忙活，偶尔迷迷糊糊地嘀咕两句。',
    '唔……看饿了。'),
  maid('witty', '调皮',
    '活泼调皮，鬼点子很多。喜欢看热闹，偶尔捉弄主人，看到有意思的事情就忍不住插嘴。',
    '偷偷尝一口应该没事吧？'),
]
export const original = presets[0]

export function builtInPersona(id) {
  return presets.find(p => p.id === id)
}

function fields(input) {
  function clean(value, max) {
    return typeof value === 'string' && value.length <= max ? value.trim() : null
  }
  const name = clean(input?.name, 24)
  const style = clean(input?.style, 1200)
  const address = clean(input?.address ?? '', 20)
  const example = clean(input?.example ?? '', 60)
  const limit = input?.limit
  if (!name || !style || address === null || example === null || ![18, 32, 48].includes(limit)
    || /[\r\n]/u.test(name + address + example)) return null
  return { name, style, address, example, limit }
}

function unpack(record) {
  if (!record) return { activeId: original.id, custom: [] }
  const data = record.payload
  if (record.kind !== 'grant' || !Array.isArray(data?.custom)) throw Error('Invalid persona record')
  const ids = new Set(presets.map(p => p.id))
  const custom = data.custom.map(entry => {
    const value = fields(entry)
    if (!value || typeof entry.id !== 'string' || !entry.id || ids.has(entry.id)) throw Error('Invalid persona')
    ids.add(entry.id)
    return { id: entry.id, ...value }
  })
  return { activeId: ids.has(data.activeId) ? data.activeId : original.id, custom }
}

function describe({ activeId, custom }) {
  return { ok: true, activeId, presets, custom }
}

export async function activePersona(credentials) {
  const { activeId, custom } = unpack(await credentials.readRecord(slot))
  return builtInPersona(activeId) ?? custom.find(p => p.id === activeId)
}

class InvalidChange extends Error {}

function update({ activeId, custom }, change) {
  const { action, id } = change
  const all = [...presets, ...custom]
  const existing = custom.find(p => p.id === id)
  if (action === 'select' && all.some(p => p.id === id)) return { activeId: id, custom }
  if (action === 'delete' && existing) {
    return { activeId: activeId === id ? original.id : activeId, custom: custom.filter(p => p.id !== id) }
  }
  if (action !== 'save' || (id !== undefined && !existing)) throw new InvalidChange('missing')
  const value = fields(change)
  if (!value) throw new InvalidChange('invalid')
  // A custom persona created before an identically named preset must stay editable.
  if (existing?.name !== value.name && all.some(p => p.id !== id && p.name.toLowerCase() === value.name.toLowerCase())) {
    throw new InvalidChange('duplicate')
  }
  const entry = { id: id ?? randomUUID(), ...value }
  return {
    activeId: entry.id,
    custom: existing ? custom.map(p => p.id === id ? entry : p) : [...custom, entry],
  }
}

export async function managePersonas(credentials, change) {
  try {
    if (change === undefined) return describe(unpack(await credentials.readRecord(slot)))
    let next
    await credentials.modifyRecord(slot, record => {
      next = update(unpack(record), change)
      return { kind: 'grant', payload: next }
    })
    return describe(next)
  } catch (error) {
    return { ok: false, error: error instanceof InvalidChange ? error.message : 'storage' }
  }
}
