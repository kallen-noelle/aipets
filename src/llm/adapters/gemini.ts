/**
 * Google Gemini 协议适配器。
 *
 * 鉴权用 `x-goog-api-key` 头，模型名要去掉接口返回里的 `models/` 前缀。
 * 这套协议同样只支持对话与模型列表。
 */

import { ChatGoogleGenerativeAI } from '@langchain/google-genai'
import axios from 'axios'

import { ADAPTER_GEMINI, type Provider } from '@/config/domains/providers'

import { baseUrlOf } from './shared'
import type { ProviderAdapter } from './types'

interface GeminiModel {
  name?: string
  supportedGenerationMethods?: string[]
}

/** 列表接口的基地址，用户填了 `/v1beta` 时不要重复拼。 */
function apiRoot(provider: Provider): string {
  const base = baseUrlOf(provider)
  return /\/v1beta$/.test(base) ? base : `${base}/v1beta`
}

export const geminiAdapter: ProviderAdapter = {
  id: ADAPTER_GEMINI,
  label: 'Gemini',

  createChatModel: ({ provider, model, temperature, topP }) => new ChatGoogleGenerativeAI({
    model,
    apiKey: provider.apiKey || 'no-key',
    baseUrl: baseUrlOf(provider),
    ...(temperature === undefined ? {} : { temperature }),
    ...(topP === undefined ? {} : { topP }),
  }),

  listModels: async (provider) => {
    const response = await axios.get<{ models?: GeminiModel[] }>(`${apiRoot(provider)}/models`, {
      headers: provider.apiKey ? { 'x-goog-api-key': provider.apiKey } : {},
      timeout: 8000,
    })

    return (response.data.models ?? [])
      // 只留能对话的模型，embedding 之类进不了选择列表。
      .filter(item => item.supportedGenerationMethods?.includes('generateContent'))
      .map(item => item.name?.replace(/^models\//, '') ?? '')
      .filter(Boolean)
  },
}
