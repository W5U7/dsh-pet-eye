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

function encodeFrameJpeg(frame, compareFrames = false) {
  const jpeg = frame.toDataURL('image/jpeg', 0.8)
  if (!compareFrames || jpeg.length <= 1_250_000) return jpeg

  // Keep comparison frames within the same image limit used by the host.
  const resized = document.createElement('canvas')
  const scale = Math.min(1, 960 / Math.max(frame.width, frame.height))
  resized.width = Math.max(1, Math.round(frame.width * scale))
  resized.height = Math.max(1, Math.round(frame.height * scale))
  resized.getContext('2d').drawImage(frame, 0, 0, resized.width, resized.height)
  return resized.toDataURL('image/jpeg', 0.65)
}

function createFrameTracker() {
  const thumbnail = document.createElement('canvas')
  thumbnail.width = signatureWidth
  thumbnail.height = signatureHeight
  const context = thumbnail.getContext('2d', { willReadFrequently: true })
  let baseline = null
  let exported = null
  let comparing = false

  return (frame, scope, { sendImage, sentFrame, compareFrames = false } = {}) => {
    // A comparison starts again when the target regains foreground focus.
    const scopeChanged = compareFrames && baseline
      && (baseline.scope.session !== scope.session || baseline.scope.focus !== scope.focus)
    if (comparing !== compareFrames || scopeChanged) {
      comparing = compareFrames
      baseline = null
      exported = null
    }
    if (exported && exported.id === sentFrame) {
      baseline = exported
      exported = null
    }
    context.drawImage(frame, 0, 0, signatureWidth, signatureHeight)
    const image = context.getImageData(0, 0, signatureWidth, signatureHeight).data
    if (!baseline) {
      baseline = { image, scope, jpeg: compareFrames ? encodeFrameJpeg(frame, true) : undefined }
      return null
    }
    if (!sendImage || !visiblyDifferent(baseline.image, image)) return null
    const frameId = crypto.randomUUID()
    const jpeg = encodeFrameJpeg(frame, compareFrames)
    // Advance the baseline only after the host actually starts a request.
    exported = { id: frameId, image, scope, jpeg: compareFrames ? jpeg : undefined }
    return { frameId, jpeg, scope, beforeJpeg: baseline.jpeg, beforeScope: baseline.scope }
  }
}
