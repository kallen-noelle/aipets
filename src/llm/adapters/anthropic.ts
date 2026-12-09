/**
 * Anthropic Messages 协议适配器。
 *
 * 只支持对话与模型列表：这套协议没有语音合成、转写与画图接口。
 * 鉴权走 `x-api-key`，浏览器直连还需要显式声明危险头。
 */

import { ChatAnthropic } from '@langchain/anthropic'
import axios from 'axios'

import { ADAPTER_ANTHROPIC, type Provider } from '@/config/domains/providers'

import { baseUrlOf } from './shared'
import type { ProviderAdapter } from './types'

/** SDK 自己会补 `/v1/messages`，所以基地址里不能再带 `/v1`。 */
function sdkRoot(provider: Provider): string {
  return baseUrlOf(provider).replace(/\/v1$/, '')
}

/** 列表接口需要完整的 `/v1/models`，用户填了 `/v1` 时不要重复拼。 */
function modelsUrl(provider: Provider): string {
  const base = baseUrlOf(provider)
  return /\/v1$/.test(base) ? `${base}/models` : `${base}/v1/models`
}

export const anthropicAdapter: ProviderAdapter = {
  id: ADAPTER_ANTHROPIC,
  label: 'Anthropic',

  createChatModel: ({ provider, model, temperature, topP }) => new ChatAnthropic({
    model,
    apiKey: provider.apiKey || 'no-key',
    anthropicApiUrl: sdkRoot(provider),
    ...(temperature === undefined ? {} : { temperature }),
    ...(topP === undefined ? {} : { topP }),
    clientOptions: { dangerouslyAllowBrowser: true },
  }),

  listModels: async (provider) => {
    const response = await axios.get<{ data?: Array<{ id?: string }> }>(modelsUrl(provider), {
      headers: {
        // 官方接口认 x-api-key，不少中转网关只认 Bearer，两种都发。
        ...(provider.apiKey
          ? { 'x-api-key': provider.apiKey, authorization: `Bearer ${provider.apiKey}` }
          : {}),
        'anthropic-version': '2023-06-01',
        // 浏览器里直连 Anthropic 必须带这个头，否则会被拒绝。
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      timeout: 8000,
    })

    return (response.data.data ?? [])
      .map(item => item.id)
      .filter((id): id is string => Boolean(id))
  },
}
