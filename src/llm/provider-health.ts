/**
 * 提供商连通性检查。
 *
 * 具体请求由协议适配器发出，不同协议的模型列表接口不一样；
 * 页面只拿结果，不关心请求细节。
 */

import type { Provider } from '@/config/domains/providers'

import { adapterFor } from './adapters'

export interface ProviderCheck {
  ok: boolean
  message: string
}

/** 请求模型列表，验证地址与凭据是否可用。 */
export async function listModels(provider: Provider): Promise<string[]> {
  return adapterFor(provider).listModels(provider)
}

/** 连通性测试，失败时返回可读原因。 */
export async function checkProvider(provider: Provider): Promise<ProviderCheck> {
  try {
    const models = await listModels(provider)
    return {
      ok: true,
      message: models.length > 0
        ? `连接正常，可用模型 ${models.length} 个`
        : '连接正常，但未返回模型列表',
    }
  }
  catch (error) {
    const status = httpStatus(error)
    if (status === 401 || status === 403)
      return { ok: false, message: '凭据无效（401/403）' }
    if (status)
      return { ok: false, message: `接口返回 ${status}` }

    return {
      ok: false,
      message: error instanceof Error ? error.message : '无法连接接口',
    }
  }
}

/**
 * 从错误里取 HTTP 状态码。
 *
 * axios 放在 `response.status`，各家 SDK 往往直接挂在 `status` 上。
 */
function httpStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null)
    return undefined

  const candidate = error as { status?: number, response?: { status?: number } }
  return candidate.response?.status ?? candidate.status
}
