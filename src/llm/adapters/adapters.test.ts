/**
 * 协议适配器测试。
 *
 * 用一个本地桩服务分别模拟三种协议，验证适配器真的能按各自的协议
 * 建出客户端、发出正确的鉴权头、拿到模型列表与流式文本。
 */

import http from 'node:http'
import type { AddressInfo } from 'node:net'

import { tool } from '@langchain/core/tools'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'

import type { Provider } from '@/config/domains/providers'

import { adapterFor } from './index'

/** 桩服务收到的最近一次请求，供断言鉴权头与请求体。 */
const seen: Array<{ path: string, method: string, headers: http.IncomingHttpHeaders, body: string }> = []

function textOfParts(parts: unknown): string {
  if (!Array.isArray(parts))
    return ''
  return parts
    .map((part) => {
      const text = (part as { text?: string }).text
      return typeof text === 'string' ? text : ''
    })
    .join('')
}

/** Anthropic 的流式事件，按官方 SSE 结构拼。 */
function anthropicStream(text: string): string {
  const events: Array<[string, unknown]> = [
    ['message_start', {
      type: 'message_start',
      message: {
        id: 'msg_stub',
        type: 'message',
        role: 'assistant',
        model: 'stub',
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 1, output_tokens: 0 },
      },
    }],
    ['content_block_start', {
      type: 'content_block_start',
      index: 0,
      content_block: { type: 'text', text: '' },
    }],
    ['content_block_delta', {
      type: 'content_block_delta',
      index: 0,
      delta: { type: 'text_delta', text },
    }],
    ['content_block_stop', { type: 'content_block_stop', index: 0 }],
    ['message_delta', {
      type: 'message_delta',
      delta: { stop_reason: 'end_turn', stop_sequence: null },
      usage: { output_tokens: 1 },
    }],
    ['message_stop', { type: 'message_stop' }],
  ]

  return `${events.map(([name, payload]) => `event: ${name}\ndata: ${JSON.stringify(payload)}\n\n`).join('')}`
}

/** Gemini 的流式分片，字段名沿用官方 camelCase。 */
function geminiChunk(text: string): string {
  return `data: ${JSON.stringify({
    candidates: [{
      content: { parts: [{ text }], role: 'model' },
      finishReason: 'STOP',
      index: 0,
    }],
  })}\n\n`
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1')
  const path = url.pathname
  const entry = { path, method: req.method ?? '', headers: req.headers, body: '' }
  seen.push(entry)

  let body = ''
  req.on('data', chunk => { body += chunk })
  req.on('end', () => {
    entry.body = body
    const payload = body ? JSON.parse(body) : {}

    // Anthropic：模型列表。靠 anthropic-version 头与 OpenAI 的 /v1/models 区分。
    if (path === '/v1/models' && req.method === 'GET' && req.headers['anthropic-version']) {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ data: [{ id: 'claude-stub' }] }))
      return
    }

    // OpenAI 兼容：模型列表。
    if (path === '/v1/models' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ data: [{ id: 'openai-stub' }] }))
      return
    }

    // Anthropic：对话。
    if (path === '/v1/messages') {
      if (payload.stream) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' })
        res.end(anthropicStream('Claude 流式'))
        return
      }

      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({
        id: 'msg_stub',
        type: 'message',
        role: 'assistant',
        model: 'stub',
        content: [{ type: 'text', text: 'Claude 普通' }],
        stop_reason: 'end_turn',
        stop_sequence: null,
        usage: { input_tokens: 1, output_tokens: 1 },
      }))
      return
    }

    // Gemini：模型列表。
    if (path === '/v1beta/models' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({
        models: [
          { name: 'models/gemini-stub', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/embed-stub', supportedGenerationMethods: ['embedContent'] },
        ],
      }))
      return
    }

    // Gemini：对话与流式对话。
    if (path.includes(':streamGenerateContent') || path.includes(':generateContent')) {
      const streaming = path.includes(':streamGenerateContent') || url.searchParams.get('alt') === 'sse'
      if (streaming) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' })
        res.end(geminiChunk('Gemini 流式'))
        return
      }

      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({
        candidates: [{
          content: { parts: [{ text: 'Gemini 普通' }], role: 'model' },
          finishReason: 'STOP',
          index: 0,
        }],
      }))
      return
    }

    // OpenAI 兼容：对话。
    if (path === '/v1/chat/completions') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({
        id: 'chatcmpl-stub',
        object: 'chat.completion',
        created: Date.now(),
        model: payload.model ?? 'stub',
        choices: [{
          index: 0,
          message: { role: 'assistant', content: 'OpenAI 普通' },
          finish_reason: 'stop',
        }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }))
      return
    }

    res.writeHead(404, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: { message: `未处理 ${req.method} ${path}` } }))
  })
})

let origin = ''

function provider(adapter: string): Provider {
  // OpenAI 兼容协议的基地址含 /v1，另外两种协议的基地址是站点根。
  const baseUrl = adapter === 'openai-compat' ? `${origin}/v1` : origin

  return {
    id: adapter,
    label: adapter,
    baseUrl,
    apiKey: 'test-key',
    capabilities: ['chat'],
    adapter,
  }
}

beforeAll(async () => {
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address() as AddressInfo
  origin = `http://127.0.0.1:${address.port}`
})

afterAll(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()))
})

describe('适配器协议', () => {
  it('OpenAI 兼容协议能普通调用并列出模型', async () => {
    const openai = adapterFor(provider('openai-compat'))
    const reply = await openai.createChatModel({ provider: provider('openai-compat'), model: 'stub' })
      .invoke('你好')

    expect(reply.content).toBe('OpenAI 普通')
    await expect(openai.listModels(provider('openai-compat'))).resolves.toEqual(['openai-stub'])

    const auth = seen.find(item => item.path === '/v1/chat/completions')?.headers.authorization
    expect(auth).toBe('Bearer test-key')
  })

  it('Anthropic 协议能普通调用与流式调用', async () => {
    const anthropic = adapterFor(provider('anthropic'))
    const model = anthropic.createChatModel({ provider: provider('anthropic'), model: 'stub' })

    expect((await model.invoke('你好')).content).toBe('Claude 普通')

    let streamed = ''
    for await (const chunk of await model.stream('你好'))
      streamed += typeof chunk.content === 'string' ? chunk.content : textOfParts(chunk.content)

    expect(streamed).toBe('Claude 流式')
    await expect(anthropic.listModels(provider('anthropic'))).resolves.toEqual(['claude-stub'])

    const headers = seen.find(item => item.path === '/v1/messages')?.headers
    // 新版 Anthropic 客户端用 Bearer 鉴权，协议版本头由 SDK 补。
    expect(headers?.authorization).toBe('Bearer test-key')
    expect(headers?.['anthropic-version']).toBeTruthy()

    const listHeaders = seen
      .find(item => item.path === '/v1/models' && item.headers['anthropic-version'])?.headers
    expect(listHeaders?.['x-api-key']).toBe('test-key')
  })

  it('Gemini 协议能普通调用、流式调用并过滤模型', async () => {
    const gemini = adapterFor(provider('gemini'))
    const model = gemini.createChatModel({ provider: provider('gemini'), model: 'gemini-stub' })

    expect((await model.invoke('你好')).content).toBe('Gemini 普通')

    let streamed = ''
    for await (const chunk of await model.stream('你好'))
      streamed += typeof chunk.content === 'string' ? chunk.content : textOfParts(chunk.content)

    expect(streamed).toBe('Gemini 流式')
    // embedding 模型不能对话，应被过滤掉。
    await expect(gemini.listModels(provider('gemini'))).resolves.toEqual(['gemini-stub'])

    const headers = seen.find(item => item.path.includes(':generateContent'))?.headers
    expect(headers?.['x-goog-api-key']).toBe('test-key')
  })

  it('三种协议都能把工具定义转成各自协议要求的字段', async () => {
    // 角色 Agent 依赖工具调用，这里确认各家协议都收到了工具声明。
    const weather = tool(async () => '晴', {
      name: 'get_weather',
      description: '查天气',
      schema: z.object({ city: z.string() }),
    })

    const cases: Array<{ adapter: string, path: string }> = [
      { adapter: 'openai-compat', path: '/v1/chat/completions' },
      { adapter: 'anthropic', path: '/v1/messages' },
      { adapter: 'gemini', path: ':generateContent' },
    ]

    for (const item of cases) {
      const model = adapterFor(provider(item.adapter)).createChatModel({
        provider: provider(item.adapter),
        model: 'stub',
      }).bindTools([weather])

      await model.invoke('今天天气')

      const body = seen.filter(entry => entry.path.includes(item.path)).at(-1)?.body ?? ''
      expect(body, `${item.adapter} 的请求体应包含工具名`).toContain('get_weather')
    }
  })
})
