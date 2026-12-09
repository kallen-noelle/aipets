/**
 * 提供商解析。
 *
 * 语音、图像与对话模块共用：把 id 解析成真正可用的提供商对象，
 * 具体怎么拼请求交给协议适配器。
 */

import { activeProvider, useProvidersStore, type Provider } from './domains/providers'

export class MissingProviderError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MissingProviderError'
  }
}

/** 取指定提供商；不传 id 时取当前激活项。 */
export function resolveProvider(providerId?: string): Provider {
  const provider = providerId
    ? useProvidersStore.getState().items.find(item => item.id === providerId)
    : activeProvider()
  if (!provider)
    throw new MissingProviderError('尚未选择模型提供商')
  if (!provider.baseUrl)
    throw new MissingProviderError('提供商缺少接口地址')

  return provider
}
