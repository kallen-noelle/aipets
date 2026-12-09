/**
 * OpenAI 兼容协议适配器。
 *
 * 绝大多数国内网关、自建 vLLM/one-api 与本地 Ollama 都走这套协议，
 * 因此它同时是默认协议和所有能力的参考实现。
 */

import { ChatOpenAI } from '@langchain/openai'
import axios from 'axios'

import { toWavBase64 } from '@/audio/wav'
import { ADAPTER_OPENAI } from '@/config/domains/providers'

import { bearerHeaders, baseUrlOf } from './shared'
import type { ProviderAdapter } from './types'

export const openaiAdapter: ProviderAdapter = {
  id: ADAPTER_OPENAI,
  label: 'OpenAI 兼容',

  createChatModel: ({ provider, model, temperature, topP }) => new ChatOpenAI({
    model,
    // 本地服务通常不校验 Key，占位值只为满足客户端必须带 Key 的校验。
    apiKey: provider.apiKey || 'no-key',
    // 未开启的采样参数不发送，避免不支持该参数的模型报错。
    ...(temperature === undefined ? {} : { temperature }),
    ...(topP === undefined ? {} : { topP }),
    configuration: {
      baseURL: baseUrlOf(provider),
      // 兼容部分不校验 User-Agent 的网关。
      dangerouslyAllowBrowser: true,
    },
  }),

  listModels: async (provider) => {
    const response = await axios.get<{ data?: Array<{ id?: string }> }>(
      `${baseUrlOf(provider)}/models`,
      { headers: bearerHeaders(provider), timeout: 8000 },
    )

    return (response.data.data ?? [])
      .map(item => item.id)
      .filter((id): id is string => Boolean(id))
  },

  synthesize: async ({ provider, text, model, voice }) => {
    const response = await axios.post(
      `${baseUrlOf(provider)}/audio/speech`,
      { model, voice, input: text, response_format: 'mp3' },
      {
        headers: bearerHeaders(provider),
        responseType: 'blob',
        timeout: 30_000,
      },
    )

    return response.data as Blob
  },

  transcribe: async ({ provider, audio, model }) => {
    const form = new FormData()
    form.append('file', audio, 'speech.webm')
    form.append('model', model)

    const response = await axios.post<{ text?: string }>(
      `${baseUrlOf(provider)}/audio/transcriptions`,
      form,
      { headers: bearerHeaders(provider), timeout: 30_000 },
    )

    return response.data.text?.trim() ?? ''
  },

  /** omni 模型没有转写接口，改为把音频放进聊天消息。 */
  transcribeViaChat: async ({ provider, audio, model }) => {
    const data = await toWavBase64(audio)

    const response = await axios.post<{
      choices?: Array<{ message?: { content?: string } }>
    }>(
      `${baseUrlOf(provider)}/chat/completions`,
      {
        model,
        messages: [
          { role: 'system', content: '你是转写引擎。只输出音频里的文字，不要解释。' },
          {
            role: 'user',
            content: [{ type: 'input_audio', input_audio: { data: `data:audio/wav;base64,${data}` } }],
          },
        ],
        stream: false,
      },
      { headers: bearerHeaders(provider), timeout: 30_000 },
    )

    return response.data.choices?.[0]?.message?.content?.trim() ?? ''
  },

  generateImage: async ({ provider, prompt, model, size }) => {
    const response = await axios.post<{
      data?: Array<{ b64_json?: string, url?: string }>
    }>(
      `${baseUrlOf(provider)}/images/generations`,
      { model, prompt, size, n: 1 },
      { headers: bearerHeaders(provider), timeout: 60_000 },
    )

    const item = response.data.data?.[0]
    if (item?.b64_json)
      return `data:image/png;base64,${item.b64_json}`

    if (item?.url)
      return item.url

    throw new Error('接口没有返回图片')
  },
}
