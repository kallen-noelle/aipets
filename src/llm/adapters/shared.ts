/**
 * 适配器共用的小工具。
 *
 * 只处理地址与请求头，不碰配置存储，避免适配器反向依赖提供商域。
 */

import type { Provider } from '@/config/domains/providers'

/** 去掉尾部斜杠的接口地址。 */
export function baseUrlOf(provider: Provider): string {
  if (!provider.baseUrl)
    throw new Error('提供商缺少接口地址')

  return provider.baseUrl.replace(/\/+$/, '')
}

/** OpenAI 系协议的鉴权头；本地服务没有 Key 时不发。 */
export function bearerHeaders(provider: Provider): Record<string, string> {
  return provider.apiKey ? { Authorization: `Bearer ${provider.apiKey}` } : {}
}
