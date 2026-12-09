/**
 * 录音转 WAV。
 *
 * 语音转写接口通常只接受 wav/mp3，浏览器的 MediaRecorder 给的是 webm，
 * 因此先解码再编码成 16 位单声道 PCM WAV。
 */

/** 把录音解码成单声道 WAV 的 base64。 */
export async function toWavBase64(blob: Blob): Promise<string> {
  const context = new AudioContext()
  try {
    const buffer = await context.decodeAudioData(await blob.arrayBuffer())
    return bytesToBase64(encodeWav(buffer.getChannelData(0), buffer.sampleRate))
  }
  finally {
    await context.close()
  }
}

/** 编码 16 位单声道 PCM WAV。 */
function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2)
  const view = new DataView(bytes.buffer)

  const writeText = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index++)
      view.setUint8(offset + index, text.charCodeAt(index))
  }

  writeText(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  writeText(8, 'WAVE')
  writeText(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeText(36, 'data')
  view.setUint32(40, samples.length * 2, true)

  let offset = 44
  for (const sample of samples) {
    const clamped = Math.max(-1, Math.min(1, sample))
    // 负值取满量程，正值少一位，避免溢出。
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7FFF, true)
    offset += 2
  }

  return bytes
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes)
    binary += String.fromCharCode(byte)

  return btoa(binary)
}
