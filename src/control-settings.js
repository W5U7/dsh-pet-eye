import { defaultRequestIntervalMs } from './observe.js'

const slot = 'dsh-pet-eyes/controls'
export const requestIntervalsMs = [10_000, defaultRequestIntervalMs, 120_000, 300_000, 600_000, 1_200_000, 1_800_000]

export function validOptions(value) {
  return requestIntervalsMs.includes(value?.requestIntervalMs) && typeof value.compareFrames === 'boolean'
}

function optionsOf(value) {
  return { requestIntervalMs: value.requestIntervalMs, compareFrames: value.compareFrames }
}

// Window preferences last only for the current binding. Only shortcuts are persisted here.
export function createControlSettings(credentials, defaults) {
  let key = null
  let override = null
  let pending = Promise.resolve()

  function describe() {
    return {
      ok: true, key, followsDefault: !override, ...optionsOf(override ?? defaults),
      defaults: optionsOf(defaults), intervals: requestIntervalsMs,
    }
  }

  return {
    select(nextKey) {
      key = nextKey
      override = null
    },
    effective: () => override ?? defaults,
    async shortcuts() {
      await pending
      const record = await credentials.readRecord(slot)
      return record?.kind === 'grant' ? record.payload?.shortcuts ?? {} : {}
    },
    saveShortcuts(shortcuts) {
      const write = pending.then(() => credentials.modifyRecord(slot, (record) => {
        const previous = record?.kind === 'grant' ? record.payload : null
        return { kind: 'grant', payload: { ...previous, shortcuts } }
      }))
      pending = write.catch(() => {})
      return write
    },
    save(expectedKey, value) {
      if (!key || key !== expectedKey || !validOptions(value)) return { ok: false }
      override = value.requestIntervalMs === defaults.requestIntervalMs && value.compareFrames === defaults.compareFrames
        ? null : optionsOf(value)
      return describe()
    },
    describe,
  }
}
