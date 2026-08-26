/** torch は標準の型定義にまだ無いため、この形で補う */
interface TorchConstraint {
  torch?: boolean
}

export async function openBackCamera(): Promise<MediaStream> {
  return await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: { ideal: 'environment' },
      // 上げすぎるとデコードが遅くなるので1280前後にとどめる
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
  })
}

export function stopStream(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop()
}

/** ライトが使えるか。Android のみ true になる想定 */
export function isTorchSupported(stream: MediaStream): boolean {
  const track = stream.getVideoTracks()[0]
  if (!track) return false
  const capabilities = track.getCapabilities?.() as (MediaTrackCapabilities & TorchConstraint) | undefined
  return capabilities?.torch === true
}

export async function setTorch(stream: MediaStream, on: boolean): Promise<void> {
  const track = stream.getVideoTracks()[0]
  if (!track) return
  await track.applyConstraints({ advanced: [{ torch: on } as TorchConstraint] } as MediaTrackConstraints)
}
