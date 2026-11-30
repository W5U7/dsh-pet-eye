const { createHash, createHmac, randomBytes, timingSafeEqual } = require('node:crypto')
const { createInterface } = require('node:readline')

const noncePattern = /^[a-f0-9]{48}$/
const tokenPattern = /^[a-f0-9]{64}$/

function addressFor(token) {
  const name = createHash('sha256').update('dsh-pet-eyes-control-v2:' + token).digest('hex')
  return '\\\\.\\pipe\\dsh-pet-eyes-' + name
}

function connectPeer(socket, token, { server = false, admit, receive }) {
  const nonce = randomBytes(24).toString('hex')
  const lines = createInterface({ input: socket, crlfDelay: Infinity })
  const proof = (role, client, host) => createHmac('sha256', token)
    .update(role + ':' + client + ':' + host).digest()
  const verifies = (value, expected) => tokenPattern.test(value)
    && timingSafeEqual(Buffer.from(value, 'hex'), expected)
  let clientNonce
  let state = server ? 'hello' : 'challenge'

  return new Promise((resolve) => {
    const deadline = setTimeout(() => socket.destroy(), 1800)
    const send = (message) => socket.write(JSON.stringify(message) + '\n')
    const ready = () => {
      state = 'ready'
      clearTimeout(deadline)
      resolve(true)
    }
    lines.on('error', () => socket.destroy())
    socket.on('error', () => socket.destroy())
    socket.once('close', () => {
      lines.close()
      clearTimeout(deadline)
      resolve(false)
    })
    lines.on('line', (line) => {
      try {
        const message = JSON.parse(line)
        if (state === 'ready') {
          receive(message)
        } else if (state === 'hello' && message?.type === 'hello' && noncePattern.test(message.nonce)) {
          clientNonce = message.nonce
          state = 'proof'
          send({ type: 'challenge', nonce, proof: proof('server', clientNonce, nonce).toString('hex') })
        } else if (state === 'challenge' && message?.type === 'challenge' && noncePattern.test(message.nonce)
          && verifies(message.proof, proof('server', nonce, message.nonce))) {
          state = 'accepted'
          send({ type: 'proof', proof: proof('client', nonce, message.nonce).toString('hex') })
        } else if (state === 'proof' && message?.type === 'proof'
          && verifies(message.proof, proof('client', clientNonce, nonce)) && admit()) {
          send({ type: 'accepted' })
          ready()
        } else if (state === 'accepted' && message?.type === 'accepted') {
          ready()
        } else {
          socket.destroy()
        }
      } catch {
        socket.destroy()
      }
    })
    if (!server) socket.once('connect', () => send({ type: 'hello', nonce }))
  })
}

module.exports = { addressFor, connectPeer, tokenPattern }
