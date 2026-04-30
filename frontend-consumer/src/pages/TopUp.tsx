import { useEffect, useState } from 'react'
import { Gift, CreditCard, ChevronRight } from 'lucide-react'
import client from '../api/client'

export default function TopUp() {
  const [user, setUser] = useState<any>(JSON.parse(localStorage.getItem('user') || '{}'))
  const [redeemCode, setRedeemCode] = useState('')
  const [redeeming, setRedeeming] = useState(false)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    client.get('/user/profile').then(r => {
      setUser(r.data)
      localStorage.setItem('user', JSON.stringify(r.data))
    })
  }, [])

  const handleRedeem = async () => {
    if (!redeemCode.trim()) return
    setRedeeming(true)
    setMsg('')
    try {
      const r = await client.post('/user/redeem', { code: redeemCode.trim() })
      setMsg(`兑换成功，获得 $${(r.data.quota / 1_000_000).toFixed(2)} 额度`)
      setRedeemCode('')
      const pr = await client.get('/user/profile')
      setUser(pr.data)
      localStorage.setItem('user', JSON.stringify(pr.data))
    } catch (e: any) {
      setMsg(e.response?.data?.error || '兑换失败')
    } finally {
      setRedeeming(false)
    }
  }

  const quotaLeft = (user.quota || 0) - (user.used_quota || 0)

  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold text-gray-800">充值中心</h1>
        <p className="text-sm text-gray-500 mt-1">兑换额度以继续使用 API 服务</p>
      </div>

      <div className="bg-gradient-to-br from-indigo-500 to-purple-600 rounded-3xl p-8 text-white relative overflow-hidden shadow-lg shadow-indigo-200">
        <div className="absolute -top-4 -right-4 p-8 opacity-20 transform rotate-12">
          <CreditCard size={140} />
        </div>
        <p className="text-indigo-100 font-medium mb-1 relative z-10">当前可用余额</p>
        <div className="text-4xl font-bold relative z-10 flex items-baseline gap-1">
          <span className="text-2xl">$</span>
          {(quotaLeft / 1_000_000).toFixed(4)}
        </div>
      </div>

      <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6 md:p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-500 flex items-center justify-center">
            <Gift size={24} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-gray-800">使用兑换码充值</h2>
            <p className="text-xs text-gray-400 mt-0.5">输入您的卡密以兑换相应额度</p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <input
              value={redeemCode}
              onChange={e => setRedeemCode(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleRedeem()}
              placeholder="请输入管理员发放的兑换码…"
              className="w-full px-4 py-3.5 rounded-2xl border-2 border-gray-100 text-base focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-50 transition-all font-mono"
            />
          </div>
          
          {msg && (
            <div className={`px-4 py-3 rounded-xl text-sm ${msg.includes('成功') ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'}`}>
              {msg}
            </div>
          )}

          <button 
            onClick={handleRedeem} 
            disabled={redeeming || !redeemCode.trim()}
            className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-bold text-base hover:bg-indigo-700 active:scale-[0.98] transition-all disabled:opacity-50 disabled:active:scale-100 shadow-sm shadow-indigo-200"
          >
            {redeeming ? '兑换中…' : '立即兑换'}
          </button>
        </div>
      </div>

      <div className="bg-gray-50 rounded-2xl p-5 border border-gray-100 flex items-center justify-between cursor-pointer hover:bg-gray-100 transition-colors">
        <div>
          <h3 className="text-sm font-bold text-gray-700">获取更多额度？</h3>
          <p className="text-xs text-gray-500 mt-0.5">如果没有兑换码，请联系系统管理员获取或购买</p>
        </div>
        <div className="w-8 h-8 rounded-full bg-white flex items-center justify-center shadow-sm">
          <ChevronRight size={16} className="text-gray-400" />
        </div>
      </div>
    </div>
  )
}
