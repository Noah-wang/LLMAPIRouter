import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Key, BarChart2, Gift, ChevronRight } from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import client from '../api/client'

function quotaToUSD(q: number) {
  return `$${(q / 1_000_000).toFixed(4)}`
}

function pct(used: number, total: number) {
  if (total <= 0) return 0
  return Math.min(100, Math.round((used / total) * 100))
}

export default function Home() {
  const [user, setUser] = useState<any>(JSON.parse(localStorage.getItem('user') || '{}'))
  const [usage, setUsage] = useState<any>(null)
  const navigate = useNavigate()

  useEffect(() => {
    client.get('/user/profile').then(r => {
      setUser(r.data)
      localStorage.setItem('user', JSON.stringify(r.data))
    })
    client.get('/user/usage', { params: { page: 1, page_size: 5 } }).then(r => setUsage(r.data))
  }, [])

  const used = user.used_quota || 0
  const total = user.quota || 1
  const remaining = total - used
  const percent = pct(used, total)

  const quickActions = [
    { icon: Key,       label: '我的密钥', desc: '查看和管理 API 密钥',  path: '/keys',   color: 'bg-indigo-50 text-indigo-600' },
    { icon: BarChart2, label: '使用记录', desc: '查看每次调用明细',     path: '/usage',  color: 'bg-green-50 text-green-600'   },
    { icon: Gift,      label: '兑换余额', desc: '输入兑换码充值',       path: '/profile', color: 'bg-orange-50 text-orange-600' },
  ]

  return (
    <div className="space-y-6">
      {/* Greeting */}
      <div>
        <p className="text-gray-400 text-sm">欢迎回来 👋</p>
        <h2 className="text-2xl font-bold text-gray-800">{user.display_name || user.username}</h2>
      </div>

      {/* Top row: balance card + quick actions */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Balance card — spans 2 cols on md */}
        <div className="md:col-span-2 bg-gradient-to-br from-indigo-600 to-purple-600 rounded-2xl p-6 text-white shadow-lg">
          <p className="text-indigo-200 text-sm mb-1">剩余余额</p>
          <p className="text-4xl font-bold mb-5">{quotaToUSD(remaining)}</p>
          <div className="bg-white/20 rounded-full h-2 mb-2">
            <div
              className="bg-white rounded-full h-2 transition-all"
              style={{ width: `${100 - percent}%` }}
            />
          </div>
          <div className="flex justify-between text-xs text-indigo-200">
            <span>已用 {quotaToUSD(used)}</span>
            <span>总额 {quotaToUSD(total)}</span>
          </div>
        </div>

        {/* Quick actions stacked */}
        <div className="flex flex-col gap-3">
          {quickActions.map(({ icon: Icon, label, desc, path, color }) => (
            <button
              key={path}
              onClick={() => navigate(path)}
              className="flex items-center gap-3 bg-white rounded-2xl px-4 py-3 shadow-sm hover:shadow-md active:scale-[0.98] transition-all text-left"
            >
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${color}`}>
                <Icon size={20} />
              </div>
              <div>
                <p className="text-sm font-semibold text-gray-800">{label}</p>
                <p className="text-xs text-gray-400">{desc}</p>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Bottom row: chart + recent calls */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 7-day chart */}
        {usage?.chart_data && (
          <div className="bg-white rounded-2xl p-5 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-700 mb-4">近 7 天花费</h3>
            <ResponsiveContainer width="100%" height={150}>
              <BarChart data={usage.chart_data} barCategoryGap="30%">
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

        {/* Recent calls */}
        {usage?.data?.length > 0 && (
          <div className="bg-white rounded-2xl shadow-sm overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-50">
              <h3 className="text-sm font-semibold text-gray-700">最近调用</h3>
              <button onClick={() => navigate('/usage')} className="text-indigo-500 text-xs flex items-center gap-0.5 hover:text-indigo-700">
                查看全部 <ChevronRight size={14} />
              </button>
            </div>
            {usage.data.slice(0, 5).map((log: any) => (
              <div key={log.id} className="flex items-center px-5 py-3 border-b border-gray-50 last:border-0">
                <div className="w-8 h-8 bg-indigo-50 rounded-xl flex items-center justify-center mr-3 text-base flex-shrink-0">🤖</div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-800 truncate">{log.model_name}</p>
                  <p className="text-xs text-gray-400">
                    {new Date(log.created_at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
                <span className="text-xs text-gray-500 font-medium">{quotaToUSD(log.quota)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
