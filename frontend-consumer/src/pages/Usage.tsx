import { useEffect, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import client from '../api/client'
import dayjs from 'dayjs'

const MODEL_EMOJI: Record<string, string> = {
  'gpt-4o': '🟢', 'gpt-4o-mini': '🟩', 'gpt-4': '🟣', 'gpt-3.5-turbo': '🔵',
  'claude': '🟠', 'gemini': '🔴', 'deepseek': '🟡',
}

function modelEmoji(name: string) {
  for (const [k, v] of Object.entries(MODEL_EMOJI)) {
    if (name.toLowerCase().includes(k)) return v
  }
  return '🤖'
}

export default function Usage() {
  const [data, setData] = useState<any[]>([])
  const [chartData, setChartData] = useState<any[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [hasMore, setHasMore] = useState(true)

  const PAGE_SIZE = 20

  const fetchData = (p: number, append = false) => {
    if (p === 1) setLoading(true)
    client.get('/user/usage', { params: { page: p, page_size: PAGE_SIZE } }).then(r => {
      const logs = r.data.data || []
      setTotal(r.data.total)
      setData(prev => append ? [...prev, ...logs] : logs)
      setChartData(r.data.chart_data || [])
      setHasMore(logs.length === PAGE_SIZE)
    }).finally(() => setLoading(false))
  }

  useEffect(() => { fetchData(1) }, [])

  const loadMore = () => {
    const next = page + 1
    setPage(next)
    fetchData(next, true)
  }

  const totalCost = data.reduce((s, l) => s + (l.quota || 0), 0)

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-800">使用记录</h2>
        <p className="text-sm text-gray-400 mt-0.5">共 {total} 条记录</p>
      </div>

      {/* Summary + Chart */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl p-5 shadow-sm flex flex-col justify-center">
          <p className="text-xs text-gray-400 mb-1">总花费</p>
          <p className="text-3xl font-bold text-gray-800">${(totalCost / 1_000_000).toFixed(4)}</p>
          <p className="text-xs text-gray-400 mt-1">共 {total} 次调用</p>
        </div>

        {chartData.length > 0 && (
          <div className="md:col-span-2 bg-white rounded-2xl p-5 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-700 mb-3">近 7 天花费趋势</h3>
            <ResponsiveContainer width="100%" height={120}>
              <BarChart data={chartData} barCategoryGap="30%">
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                <YAxis hide />
                <Tooltip
                  formatter={(v: number) => [`$${(v / 1_000_000).toFixed(4)}`, '花费']}
                  contentStyle={{ borderRadius: 8, border: 'none', boxShadow: '0 4px 16px rgba(0,0,0,0.1)' }}
                />
                <Bar dataKey="cost" fill="#6366f1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Log list */}
      {loading && page === 1 ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => <div key={i} className="h-20 bg-gray-100 rounded-2xl animate-pulse" />)}
        </div>
      ) : data.length === 0 ? (
        <div className="text-center py-24 bg-white rounded-2xl shadow-sm">
          <div className="text-5xl mb-3">📭</div>
          <p className="text-gray-500 font-medium">还没有使用记录</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-sm overflow-hidden">
          {/* Table header (desktop only) */}
          <div className="hidden md:grid grid-cols-[2fr_1fr_1fr_1fr_80px] gap-4 px-5 py-3 border-b border-gray-100 text-xs font-medium text-gray-400">
            <span>模型</span>
            <span>时间</span>
            <span>Token 用量</span>
            <span>耗时</span>
            <span className="text-right">花费</span>
          </div>

          {data.map((log, i) => (
            <div
              key={log.id}
              className={`flex md:grid md:grid-cols-[2fr_1fr_1fr_1fr_80px] items-center gap-4 px-5 py-4 ${
                i < data.length - 1 ? 'border-b border-gray-50' : ''
              }`}
            >
              {/* Model */}
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-xl flex-shrink-0">{modelEmoji(log.model_name)}</span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-800 truncate">{log.model_name}</p>
                  {log.status_code !== 200 && (
                    <span className="text-xs bg-red-50 text-red-400 px-1.5 py-0.5 rounded-full">失败</span>
                  )}
                </div>
              </div>

              {/* Time */}
              <p className="text-xs text-gray-400 hidden md:block">
                {dayjs(log.created_at).format('MM/DD HH:mm')}
              </p>

              {/* Tokens */}
              <p className="text-xs text-gray-500 hidden md:block">
                {log.total_tokens?.toLocaleString() || 0} tokens
              </p>

              {/* Duration */}
              <p className="text-xs text-gray-400 hidden md:block">
                {log.duration}ms
              </p>

              {/* Cost */}
              <div className="ml-auto md:ml-0 text-right flex-shrink-0">
                <p className="text-sm font-semibold text-gray-700">${(log.quota / 1_000_000).toFixed(4)}</p>
                <p className="text-xs text-gray-400 md:hidden">{dayjs(log.created_at).format('MM/DD HH:mm')}</p>
              </div>
            </div>
          ))}

          {hasMore && (
            <button
              onClick={loadMore}
              className="w-full py-4 text-indigo-500 text-sm font-medium border-t border-gray-50 hover:bg-gray-50 transition-colors"
            >
              加载更多
            </button>
          )}
        </div>
      )}
    </div>
  )
}
