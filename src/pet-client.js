const statePath = '/dsh-pet-7340/state'
const checkTimeoutMs = 3000

export async function checkPet(getOrigin, id) {
  let response
  try {
    const url = new URL(statePath, getOrigin())
    response = await fetch(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(checkTimeoutMs),
    })
  } catch (error) {
    const reason = error?.name === 'TimeoutError' ? 'state-timeout' : 'state-unreachable'
    return { id, available: false, reason }
  }

  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    return { id, available: false, reason: 'state-http-error', status: response.status }
  }

  let state
  try {
    state = await response.json()
  } catch {
    return { id, available: false, reason: 'state-invalid' }
  }

  const pets = state?.pets
  if (!pets || typeof pets !== 'object' || Array.isArray(pets)) {
    return { id, available: false, reason: 'state-invalid' }
  }
  if (!Object.hasOwn(pets, id)) {
    return { id, available: false, reason: 'pet-not-found' }
  }

  return { id, available: true }
}
