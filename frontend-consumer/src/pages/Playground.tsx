import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  Copy,
  Edit3,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Trash2,
  X,
  Zap,
} from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { oneLight } from 'react-syntax-highlighter/dist/esm/styles/prism'
import client from '../api/client'
import { ProviderLogo } from '../components/ProviderLogo'

interface ModelInfo {
  id: string
  name: string
  provider: string
  description?: string
  context_window?: number
  max_output?: number
  input_price?: number
  output_price?: number
  tags?: string[]
  available: boolean
}

interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
}

interface Stats {
  prompt_tokens: number
  completion_tokens: number
  cost: number
  duration: number
}

interface RunParams {
  temperature: number
  max_tokens: number
  top_p: number
}


const PARAM_DEFAULTS: RunParams = {
  temperature: 0.7,
  max_tokens: 1024,
  top_p: 1,
}

function createId() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

function formatTokens(n?: number) {
  if (!n) return '未知'
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${Math.round(n / 1_000)}K`
  return n.toLocaleString()
}

function formatPrice(n?: number) {
  if (n === undefined || n === null) return '未知'
  if (n === 0) return '免费'
  return `$${n.toLocaleString('en-US', { maximumFractionDigits: 4 })}`
}

function formatCost(n: number) {
  if (!Number.isFinite(n) || n <= 0) return '$0'
  if (n < 0.0001) return '<$0.0001'
  return `$${n.toFixed(4)}`
}

const markdownComponents = {
  p: ({ children }: any) => <p className="mb-3 last:mb-0">{children}</p>,
  ul: ({ children }: any) => <ul className="mb-3 list-disc space-y-1 pl-5 last:mb-0">{children}</ul>,
  ol: ({ children }: any) => <ol className="mb-3 list-decimal space-y-1 pl-5 last:mb-0">{children}</ol>,
  li: ({ children }: any) => <li className="pl-1">{children}</li>,
  blockquote: ({ children }: any) => (
    <blockquote className="my-3 border-l-4 border-indigo-200 bg-indigo-50/60 px-3 py-2 text-gray-700">
      {children}
    </blockquote>
  ),
  table: ({ children }: any) => (
    <div className="my-3 overflow-x-auto rounded-xl border border-gray-200">
      <table className="min-w-full divide-y divide-gray-200 text-left text-sm">{children}</table>
    </div>
  ),
  thead: ({ children }: any) => <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">{children}</thead>,
  th: ({ children }: any) => <th className="px-3 py-2 font-semibold">{children}</th>,
  td: ({ children }: any) => <td className="border-t border-gray-100 px-3 py-2 align-top">{children}</td>,
  a: ({ children, href }: any) => (
    <a href={href} target="_blank" rel="noreferrer" className="font-medium text-indigo-600 hover:text-indigo-700">
      {children}
    </a>
  ),
  code: ({ className, children, ...props }: any) => {
    const match = /language-(\w+)/.exec(className || '')
    const code = String(children).replace(/\n$/, '')
    const isBlock = Boolean(match) || code.includes('\n')

    if (isBlock) {
      return (
        <SyntaxHighlighter
          {...props}
          PreTag="div"
          language={match?.[1] || 'text'}
          style={oneLight}
          wrapLongLines
          customStyle={{
            margin: '0.75rem 0',
            borderRadius: '0.75rem',
            border: '1px solid #e5e7eb',
            fontSize: '0.82rem',
          }}
        >
          {code}
        </SyntaxHighlighter>
      )
    }

    return (
      <code className="rounded-md bg-gray-100 px-1.5 py-0.5 text-[0.86em] text-gray-800" {...props}>
        {children}
      </code>
    )
  },
}

function ParamSlider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  description,
  formatValue = (v: number) => String(v),
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
  description: string
  formatValue?: (value: number) => string
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-gray-800">{label}</p>
          <p className="text-xs text-gray-400">{description}</p>
        </div>
        <span className="min-w-14 rounded-lg bg-gray-100 px-2 py-1 text-right text-xs font-semibold text-gray-700">
          {formatValue(value)}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={e => onChange(Number(e.target.value))}
        className="w-full accent-indigo-600"
      />
    </div>
  )
}

function AssistantMarkdown({ content }: { content: string }) {
  return (
    <div className="prose-sm max-w-none text-gray-800 prose-headings:mb-2 prose-headings:mt-4 prose-headings:text-gray-900">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
        {content}
      </ReactMarkdown>
    </div>
  )
}

export default function Playground() {
  const [models, setModels] = useState<ModelInfo[]>([])
  const [selectedModel, setSelectedModel] = useState('')
  const [modelOpen, setModelOpen] = useState(false)
  const [apiKey, setApiKey] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [systemPrompt, setSystemPrompt] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [stats, setStats] = useState<Stats | null>(null)
  const [noKey, setNoKey] = useState(false)
  const [params, setParams] = useState<RunParams>(PARAM_DEFAULTS)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    Promise.all([
      client.get('/user/models'),
      client.get('/user/tokens'),
    ]).then(([mRes, tRes]) => {
      const available = (mRes.data.data || []).filter((m: ModelInfo) => m.available)
      setModels(available)
      if (available.length > 0) setSelectedModel(available[0].id)

      const tokens = (tRes.data.data || []).filter((t: any) => t.status === 1)
      if (tokens.length > 0) {
        setApiKey(tokens[0].key)
      } else {
        setNoKey(true)
      }
    })
  }, [])

  const selectedModelInfo = useMemo(
    () => models.find(m => m.id === selectedModel),
    [models, selectedModel],
  )

  const maxTokensCap = selectedModelInfo?.max_output && selectedModelInfo.max_output > 0
    ? selectedModelInfo.max_output
    : 8192

  useEffect(() => {
    setParams(prev => (
      prev.max_tokens > maxTokensCap ? { ...prev, max_tokens: maxTokensCap } : prev
    ))
  }, [maxTokensCap])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages])

  const calculateCost = (promptTokens: number, completionTokens: number) => {
    const inputPrice = selectedModelInfo?.input_price || 0
    const outputPrice = selectedModelInfo?.output_price || 0
    return (promptTokens * inputPrice + completionTokens * outputPrice) / 1_000_000
  }

  const runCompletion = async (history: Message[]) => {
    if (!selectedModel || streaming || !apiKey || history.length === 0) return

    const assistantId = createId()
    setMessages([...history, { id: assistantId, role: 'assistant', content: '' }])
    setStats(null)
    setStreaming(true)

    const body = {
      model: selectedModel,
      messages: systemPrompt.trim()
        ? [
            { role: 'system', content: systemPrompt.trim() },
            ...history.map(({ role, content }) => ({ role, content })),
          ]
        : history.map(({ role, content }) => ({ role, content })),
      stream: true,
      temperature: params.temperature,
      top_p: params.top_p,
      max_tokens: Math.max(1, Math.min(params.max_tokens, maxTokensCap)),
    }

    let assistantContent = ''
    const startTime = Date.now()
    let promptTokens = 0
    let completionTokens = 0

    try {
      const res = await fetch('/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error?.message || `HTTP ${res.status}`)
      }

      if (!res.body) throw new Error('响应体为空')

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })

        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''

        for (const line of lines) {
          if (!line.startsWith('data:')) continue
          const data = line.slice(5).trim()
          if (!data || data === '[DONE]') continue

          try {
            const chunk = JSON.parse(data)
            const delta = chunk.choices?.[0]?.delta?.content
            if (delta) {
              assistantContent += delta
              setMessages(prev => prev.map(msg => (
                msg.id === assistantId ? { ...msg, content: assistantContent } : msg
              )))
            }
            if (chunk.usage) {
              promptTokens = chunk.usage.prompt_tokens || promptTokens
              completionTokens = chunk.usage.completion_tokens || completionTokens
            }
          } catch {
            // Ignore malformed keep-alive chunks from upstream SSE streams.
          }
        }
      }

      setStats({
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        cost: calculateCost(promptTokens, completionTokens),
        duration: Date.now() - startTime,
      })
    } catch (e: any) {
      setMessages(prev => prev.map(msg => (
        msg.id === assistantId ? { ...msg, content: `请求失败：${e.message}` } : msg
      )))
    } finally {
      setStreaming(false)
    }
  }

  const send = () => {
    const content = input.trim()
    if (!content || !selectedModel || streaming || !apiKey) return

    const userMsg: Message = { id: createId(), role: 'user', content }
    setInput('')
    if (textareaRef.current) textareaRef.current.style.height = 'auto'
    void runCompletion([...messages, userMsg])
  }

  const regenerate = (assistantIndex: number) => {
    if (streaming) return
    const history = messages.slice(0, assistantIndex)
    if (!history.some(msg => msg.role === 'user')) return
    void runCompletion(history)
  }

  const startEdit = (msg: Message) => {
    if (streaming) return
    setEditingId(msg.id)
    setEditDraft(msg.content)
  }

  const cancelEdit = () => {
    setEditingId(null)
    setEditDraft('')
  }

  const saveEdit = (index: number) => {
    const content = editDraft.trim()
    if (!content || streaming) return
    const next = messages
      .map((msg, i) => (i === index ? { ...msg, content } : msg))
      .slice(0, index + 1)

    setEditingId(null)
    setEditDraft('')
    void runCompletion(next)
  }

  const copyReply = async (msg: Message) => {
    await navigator.clipboard.writeText(msg.content)
    setCopiedId(msg.id)
    window.setTimeout(() => setCopiedId(current => (current === msg.id ? null : current)), 1200)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      send()
    }
  }

  const clearChat = () => {
    if (streaming) return
    setMessages([])
    setStats(null)
    setEditingId(null)
    setEditDraft('')
  }

  const emptyState = (
    <div className="flex h-full items-center justify-center">
      <div className="text-center">
        <div className="mb-3 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50">
          <Zap className="h-7 w-7 text-indigo-300" />
        </div>
        <p className="text-sm font-medium text-gray-500">发送消息开始测试</p>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-[calc(100vh-170px)] flex-col lg:h-[calc(100vh-112px)]">
      <div className="mb-4 flex flex-shrink-0 items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-800">Playground</h2>
          <p className="mt-0.5 text-sm text-gray-400">在线测试 API</p>
        </div>
        <button
          onClick={clearChat}
          disabled={streaming || messages.length === 0}
          className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-500 shadow-sm transition-colors hover:border-gray-300 hover:text-gray-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Trash2 size={15} />
          清空对话
        </button>
      </div>

      {noKey ? (
        <div className="flex flex-1 items-center justify-center rounded-2xl bg-white shadow-sm">
          <div className="p-8 text-center">
            <div className="mb-4 text-5xl">🔑</div>
            <p className="mb-1 font-semibold text-gray-700">还没有 API 密钥</p>
            <p className="text-sm text-gray-400">请先在「密钥」页面创建一个 API 密钥</p>
          </div>
        </div>
      ) : models.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-2xl bg-white shadow-sm">
          <div className="p-8 text-center">
            <div className="mb-4 text-5xl">🤖</div>
            <p className="mb-1 font-semibold text-gray-700">暂无可用模型</p>
            <p className="text-sm text-gray-400">管理员尚未配置任何渠道</p>
          </div>
        </div>
      ) : (
        <div className="grid flex-1 gap-4 overflow-visible lg:min-h-0 lg:grid-cols-[320px_minmax(0,1fr)]">
          <aside className="space-y-4 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
            <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
              <div className="mb-4 flex items-center gap-2">
                <SlidersHorizontal size={17} className="text-indigo-500" />
                <h3 className="font-semibold text-gray-800">参数面板</h3>
              </div>

              <div className="space-y-4">
                <div className="relative">
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-gray-400">
                    模型
                  </label>
                  <button
                    onClick={() => setModelOpen(!modelOpen)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-gray-200 px-3 py-2.5 text-sm transition-colors hover:border-indigo-300"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <ProviderLogo provider={selectedModelInfo?.provider || ''} size={22} />
                      <span className="truncate font-medium text-gray-800">{selectedModelInfo?.name || selectedModel}</span>
                    </span>
                    <ChevronDown size={15} className={`flex-shrink-0 text-gray-400 transition-transform ${modelOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {modelOpen && (
                    <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-lg">
                      {models.map(m => (
                        <button
                          key={m.id}
                          onClick={() => {
                            setSelectedModel(m.id)
                            setModelOpen(false)
                          }}
                          className={`flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-gray-50 ${
                            selectedModel === m.id ? 'bg-indigo-50 text-indigo-700' : 'text-gray-700'
                          }`}
                        >
                          <ProviderLogo provider={m.provider} size={20} />
                          <span className="min-w-0 flex-1 truncate font-medium">{m.name}</span>
                          <span className="flex-shrink-0 text-xs text-gray-400">{m.provider}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-gray-400">
                    系统提示词
                  </label>
                  <textarea
                    value={systemPrompt}
                    onChange={e => setSystemPrompt(e.target.value)}
                    placeholder="可选，定义助手角色或输出规则"
                    rows={4}
                    className="w-full resize-none rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-indigo-300"
                  />
                </div>

                <div className="space-y-5 border-t border-gray-100 pt-4">
                  <ParamSlider
                    label="Temperature"
                    value={params.temperature}
                    min={0}
                    max={2}
                    step={0.1}
                    description="越高越发散"
                    formatValue={v => v.toFixed(1)}
                    onChange={value => setParams(prev => ({ ...prev, temperature: value }))}
                  />
                  <ParamSlider
                    label="Max tokens"
                    value={Math.min(params.max_tokens, maxTokensCap)}
                    min={1}
                    max={maxTokensCap}
                    step={maxTokensCap > 8192 ? 512 : 128}
                    description="单次回复长度上限"
                    formatValue={v => Math.round(v).toLocaleString()}
                    onChange={value => setParams(prev => ({ ...prev, max_tokens: Math.round(value) }))}
                  />
                  <ParamSlider
                    label="Top P"
                    value={params.top_p}
                    min={0.1}
                    max={1}
                    step={0.05}
                    description="核采样范围"
                    formatValue={v => v.toFixed(2)}
                    onChange={value => setParams(prev => ({ ...prev, top_p: value }))}
                  />
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
              <h3 className="mb-3 font-semibold text-gray-800">模型信息</h3>
              <div className="space-y-3 text-sm">
                <div>
                  <p className="text-xs text-gray-400">模型 ID</p>
                  <code className="break-all text-xs text-gray-600">{selectedModelInfo?.id || selectedModel}</code>
                </div>
                {selectedModelInfo?.description && (
                  <p className="text-sm leading-relaxed text-gray-500">{selectedModelInfo.description}</p>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-gray-50 p-3">
                    <p className="text-xs text-gray-400">上下文</p>
                    <p className="mt-1 font-semibold text-gray-800">{formatTokens(selectedModelInfo?.context_window)}</p>
                  </div>
                  <div className="rounded-xl bg-gray-50 p-3">
                    <p className="text-xs text-gray-400">最大输出</p>
                    <p className="mt-1 font-semibold text-gray-800">{formatTokens(selectedModelInfo?.max_output)}</p>
                  </div>
                  <div className="rounded-xl bg-gray-50 p-3">
                    <p className="text-xs text-gray-400">输入 / 1M</p>
                    <p className="mt-1 font-semibold text-gray-800">{formatPrice(selectedModelInfo?.input_price)}</p>
                  </div>
                  <div className="rounded-xl bg-gray-50 p-3">
                    <p className="text-xs text-gray-400">输出 / 1M</p>
                    <p className="mt-1 font-semibold text-gray-800">{formatPrice(selectedModelInfo?.output_price)}</p>
                  </div>
                </div>
                {selectedModelInfo?.tags && selectedModelInfo.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {selectedModelInfo.tags.map(tag => (
                      <span key={tag} className="rounded-full bg-indigo-50 px-2 py-1 text-xs font-medium text-indigo-600">
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </aside>

          <section className="flex min-h-[620px] min-w-0 flex-col rounded-2xl border border-gray-100 bg-white shadow-sm lg:min-h-0">
            <div className="flex flex-shrink-0 items-center justify-between gap-3 border-b border-gray-100 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-gray-800">{selectedModelInfo?.name || selectedModel}</p>
                <p className="text-xs text-gray-400">
                  {streaming ? '正在流式生成' : `${messages.length} 条消息`}
                </p>
              </div>
              {stats && (
                <div className="hidden items-center gap-2 rounded-full bg-gray-50 px-3 py-1.5 text-xs text-gray-500 md:flex">
                  <span>输入 {stats.prompt_tokens}</span>
                  <span>输出 {stats.completion_tokens}</span>
                  <span>{formatCost(stats.cost)}</span>
                  <span>{stats.duration}ms</span>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-5" onClick={() => setModelOpen(false)}>
              {messages.length === 0 ? emptyState : (
                <div className="space-y-5">
                  {messages.map((msg, i) => {
                    const isAssistant = msg.role === 'assistant'
                    const isEditing = editingId === msg.id
                    const isStreamingMessage = isAssistant && streaming && i === messages.length - 1

                    return (
                      <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                        <div className={`group min-w-0 ${msg.role === 'user' ? 'max-w-[78%]' : 'max-w-[92%]'} md:max-w-[82%]`}>
                          {isEditing ? (
                            <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-2">
                              <textarea
                                value={editDraft}
                                onChange={e => setEditDraft(e.target.value)}
                                rows={4}
                                className="w-full resize-y rounded-xl border border-indigo-100 bg-white px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-indigo-300"
                              />
                              <div className="mt-2 flex justify-end gap-2">
                                <button
                                  onClick={cancelEdit}
                                  className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-gray-500 hover:bg-white"
                                >
                                  <X size={14} />
                                  取消
                                </button>
                                <button
                                  onClick={() => saveEdit(i)}
                                  disabled={!editDraft.trim()}
                                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-indigo-600 px-2.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-40"
                                >
                                  <Check size={14} />
                                  保存并重跑
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                                msg.role === 'user'
                                  ? 'rounded-br-sm bg-indigo-600 text-white'
                                  : 'rounded-bl-sm border border-gray-100 bg-gray-50 text-gray-800'
                              }`}>
                                {isAssistant ? (
                                  msg.content ? <AssistantMarkdown content={msg.content} /> : null
                                ) : (
                                  <div className="whitespace-pre-wrap break-words">{msg.content}</div>
                                )}
                                {isStreamingMessage && (
                                  <span className="ml-1 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-gray-400 align-text-bottom" />
                                )}
                              </div>

                              <div className={`mt-1.5 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 ${
                                msg.role === 'user' ? 'justify-end' : 'justify-start'
                              }`}>
                                {isAssistant ? (
                                  <>
                                    <button
                                      onClick={() => copyReply(msg)}
                                      disabled={!msg.content}
                                      title="复制回复"
                                      className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-40"
                                    >
                                      {copiedId === msg.id ? <Check size={13} /> : <Copy size={13} />}
                                      {copiedId === msg.id ? '已复制' : '复制'}
                                    </button>
                                    <button
                                      onClick={() => regenerate(i)}
                                      disabled={streaming}
                                      title="重新生成"
                                      className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-40"
                                    >
                                      <RefreshCw size={13} />
                                      重生成
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    onClick={() => startEdit(msg)}
                                    disabled={streaming}
                                    title="编辑消息"
                                    className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-gray-300 hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-40"
                                  >
                                    <Edit3 size={13} />
                                    编辑
                                  </button>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    )
                  })}

                  {stats && (
                    <div className="flex justify-center md:hidden">
                      <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-full bg-gray-50 px-4 py-1.5 text-xs text-gray-400">
                        <span>输入 {stats.prompt_tokens}</span>
                        <span>输出 {stats.completion_tokens}</span>
                        <span>{formatCost(stats.cost)}</span>
                        <span>{stats.duration}ms</span>
                      </div>
                    </div>
                  )}
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            <div className="flex flex-shrink-0 items-end gap-2 border-t border-gray-100 p-3">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="输入消息，Enter 发送，Shift+Enter 换行"
                rows={1}
                disabled={streaming}
                className="max-h-36 min-h-11 flex-1 resize-none rounded-xl border border-gray-200 px-3 py-2.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-indigo-300 disabled:opacity-60"
                onInput={e => {
                  const el = e.currentTarget
                  el.style.height = 'auto'
                  el.style.height = Math.min(el.scrollHeight, 144) + 'px'
                }}
              />
              <button
                onClick={send}
                disabled={!input.trim() || streaming}
                title="发送"
                className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white transition-colors hover:bg-indigo-700 disabled:opacity-40"
              >
                <Send size={17} />
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
