const signatureWidth = 256
const signatureHeight = 144
const tileSize = 8

function visiblyDifferent(before, after) {
  for (let top = 0; top < signatureHeight; top += tileSize) {
    for (let left = 0; left < signatureWidth; left += tileSize) {
      let changed = 0
      for (let y = top; y < top + tileSize; y++) {
        for (let x = left; x < left + tileSize; x++) {
          const offset = (y * signatureWidth + x) * 4
          const distance = Math.abs(before[offset] - after[offset])
            + Math.abs(before[offset + 1] - after[offset + 1])
            + Math.abs(before[offset + 2] - after[offset + 2])
          if (distance >= 72 && ++changed >= 6) return true
        }
      }
    }
  }
  return false
}

function createFrameTracker() {
  const thumbnail = document.createElement('canvas')
  thumbnail.width = signatureWidth
  thumbnail.height = signatureHeight
  const context = thumbnail.getContext('2d', { willReadFrequently: true })
  let baseline = null
  let exported = null

  return (frame, { sendImage, sentFrame } = {}) => {
    if (exported && exported.id === sentFrame) {
      baseline = exported.image
      exported = null
    }
    context.drawImage(frame, 0, 0, signatureWidth, signatureHeight)
    const image = context.getImageData(0, 0, signatureWidth, signatureHeight).data
    if (!baseline) {
      baseline = image
      return null
    }
    if (!sendImage || !visiblyDifferent(baseline, image)) return null
    // Advance the baseline only after the host actually starts a request.
    exported = { id: crypto.randomUUID(), image }
    return exported.id
  }
}
