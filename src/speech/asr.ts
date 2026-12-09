/**
 * 录音与转写。
 *
 * 录音走 MediaRecorder，转写交给当前提供商协议的适配器：
 * OpenAI 兼容协议有专门的转写接口，其他协议只支持用对话模型转写。
 */

import { HumanMessage, SystemMessage } from 'langchain'

import { useDesktopPreferencesStore } from '@/config/domains/desktop'
import { useHearingStore } from '@/config/domains/hearing'
import { transcriptionProvider } from '@/config/domains/providers'
import { useSpeechStore } from '@/config/domains/speech'
import { resolveProvider } from '@/config/provider-access'
import { adapterFor } from '@/llm/adapters'
import { createChatModel } from '@/llm/client'

/** 一次录音会话。 */
export class Recorder {
  private stream: MediaStream | null = null
  private recorder: MediaRecorder | null = null
  private chunks: Blob[] = []

  async start(): Promise<void> {
    const { inputDeviceId } = useSpeechStore.getState()
    const preferences = useDesktopPreferencesStore.getState()
    const audio: MediaTrackConstraints = {
      ...(inputDeviceId ? { deviceId: { exact: inputDeviceId } } : {}),
      echoCancellation: preferences.echoCancellation,
      noiseSuppression: preferences.noiseSuppression,
      autoGainControl: preferences.autoGainControl,
    }

    this.stream = await navigator.mediaDevices.getUserMedia({ audio })
    this.chunks = []

    this.recorder = new MediaRecorder(this.stream)
    this.recorder.addEventListener('dataavailable', (event) => {
      if (event.data.size > 0)
        this.chunks.push(event.data)
    })
    this.recorder.start()
  }

  /** 取消录音，丢弃已录内容。 */
  cancel(): void {
    this.recorder?.stop()
    this.stream?.getTracks().forEach(track => track.stop())
    this.stream = null
    this.recorder = null
    this.chunks = []
  }

  /** 结束录音并返回音频。 */
  async stop(): Promise<Blob> {
    const recorder = this.recorder
    if (!recorder)
      throw new Error('尚未开始录音')

    await new Promise<void>((resolve) => {
      recorder.addEventListener('stop', () => resolve(), { once: true })
      recorder.stop()
    })

    this.stream?.getTracks().forEach(track => track.stop())
    this.stream = null
    this.recorder = null

    return new Blob(this.chunks, { type: recorder.mimeType || 'audio/webm' })
  }
}

/** 把录音转成文字。 */
export async function transcribe(audio: Blob): Promise<string> {
  const provider = resolveProvider(transcriptionProvider()?.id)
  const adapter = adapterFor(provider)
  if (!adapter.transcribe)
    throw new Error(`「${provider.label}」的协议不支持转写`)

  const { transcriberModel } = useHearingStore.getState()
  const text = await adapter.transcribe({
    provider,
    audio,
    model: transcriberModel || 'whisper-1',
  })

  return rephraseTranscript(text)
}

/**
 * 用对话模型转写录音。
 *
 * omni 模型没有 `/audio/transcriptions` 接口，改为把音频放进聊天消息。
 */
export async function transcribeWithOmni(audio: Blob): Promise<string> {
  const provider = resolveProvider(transcriptionProvider()?.id)
  const adapter = adapterFor(provider)
  if (!adapter.transcribeViaChat)
    throw new Error(`「${provider.label}」的协议不支持用对话模型转写`)

  const { transcriberModel } = useHearingStore.getState()
  const text = await adapter.transcribeViaChat({
    provider,
    audio,
    model: transcriberModel.trim() || 'qwen3.8-omni-flash',
  })

  return rephraseTranscript(text)
}

/** 按改写模型整理转写文本。未配置模型或调用失败时原样返回。 */
async function rephraseTranscript(text: string): Promise<string> {
  const { rephraseModel, rephraseProviderId } = useHearingStore.getState()
  if (!text || !rephraseModel.trim())
    return text

  try {
    const model = createChatModel({
      model: rephraseModel,
      providerId: rephraseProviderId || undefined,
    })
    const reply = await model.invoke([
      new SystemMessage('你负责整理语音转写。只输出整理后的文字，不要解释。'),
      new HumanMessage(text),
    ])
    return typeof reply.content === 'string' && reply.content.trim()
      ? reply.content.trim()
      : text
  }
  catch (error) {
    // 改写失败时保留原始转写，避免整段语音输入丢失。
    console.warn('[aipets] 转写改写失败', error)
    return text
  }
}
