// Decoder for Roadroller's text model, adapted from its public-domain decoder.
// The HTML data block stores base-95 rANS digits (all printable ASCII).
// The block contains the player, worker, shaders, tables, CSS and Wasm.
export const model = {
  inBits: 8, outBits: -95, contextBits: 19, precision: 16,
  modelMaxCount: 4, modelRecipBaseCount: 15, recipLearningRate: 1400,
  sparseSelectors: [0,1,2,3,4,5,6,7,13,15,24,25,49,98,140], modelQuotes: false
}

export function decodeBytes(data, state, size, patterns) {
  const contexts = patterns.split('0')
  const count = contexts.length
  const slots = count * (1<<model.contextBits)
  const probs = new Uint16Array(slots).fill(32768)
  const visits = new Uint8Array(slots)
  const weights = contexts.map(() => 0)
  const output = new Uint8Array(size)
  let pos = 0

  for (let i=0; i<size; i++) {
    // Each pattern selects previously decoded characters as context.
    const keys = contexts.map(pattern => {
      let h = 0
      for (const distance of pattern) h = h*997 + (output[i-distance]|0) | 0
      return h*997
    })
    let prefix = 1
    while (prefix<256) {
      let sum = 0
      const indices = keys.map((key,j) => ((key+prefix)&((1<<model.contextBits)-1))*count+j)
      const features = indices.map((k,j) => {
        const p = 2*probs[k]+1
        const score = Math.log(p/(131072-p))
        sum += weights[j]*score
        return score/model.recipLearningRate
      })
      const threshold = 131071/(1+Math.exp(-sum)) | 1
      while (state<2097152) state = state*95+data.charCodeAt(pos++)-32
      const low = state % 131072
      const bit = low<threshold
      state = low + (bit ? threshold : 131072-threshold)*(state>>17) - !bit*threshold
      indices.forEach((k,j) => {
        visits[k] += visits[k]<model.modelMaxCount
        probs[k] += ((bit*65536-probs[k])<<13)/(visits[k]+1/model.modelRecipBaseCount)>>13
        weights[j] += features[j]*(bit-threshold/131072)
      })
      prefix = 2*prefix+bit
    }
    output[i] = prefix-256
  }
  return output
}
