/**
 * 适配器注册表。
 *
 * 预置供应商与设置页都通过这里取协议信息；未知协议回退到 OpenAI 兼容，
 * 保证旧配置（没有 adapter 字段）依然可用。
 */

import { ADAPTER_OPENAI, type Provider } from '@/config/domains/providers'

import { anthropicAdapter } from './anthropic'
import { geminiAdapter } from './gemini'
import { openaiAdapter } from './openai'
import type { ProviderAdapter } from './types'

const adapters: ProviderAdapter[] = [openaiAdapter, anthropicAdapter, geminiAdapter]
const registry = new Map(adapters.map(adapter => [adapter.id, adapter]))

/** 设置页可选协议，顺序即展示顺序。 */
export const adapterChoices = adapters.map(adapter => ({ id: adapter.id, label: adapter.label }))

/** 取某个提供商实际使用的适配器。 */
export function adapterFor(provider: Provider): ProviderAdapter {
  return registry.get(provider.adapter ?? ADAPTER_OPENAI) ?? registry.get(ADAPTER_OPENAI)!
}

/** 按标识找适配器，找不到返回 undefined。 */
export function adapterById(id: string): ProviderAdapter | undefined {
  return registry.get(id)
}
