import { useEffect, useState } from 'react'
import { Row, Col, Card, Statistic, Typography, Spin, Table } from 'antd'
import { UserOutlined, ApiOutlined, ThunderboltOutlined, DollarOutlined } from '@ant-design/icons'
import { Line } from '@ant-design/charts'
import client from '../api/client'

const { Title } = Typography

interface DashboardData {
  user_count: number
  channel_count: number
  token_count: number
  today_requests: number
  today_cost: number
  chart_data: { date: string; count: number }[]
}

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    client.get('/admin/dashboard').then(r => setData(r.data)).finally(() => setLoading(false))
  }, [])

  if (loading) return <div style={{ textAlign: 'center', padding: 80 }}><Spin size="large" /></div>
  if (!data) return null

  const chartConfig = {
    data: data.chart_data,
    xField: 'date',
    yField: 'count',
    smooth: true,
    color: '#6366f1',
    area: { style: { fill: 'l(270) 0:#6366f100 1:#6366f133' } },
    point: { size: 4, style: { fill: '#6366f1' } },
    yAxis: { label: { formatter: (v: string) => v } },
    tooltip: { formatter: (d: any) => ({ name: '请求数', value: d.count }) },
  }

  const quotaToUSD = (q: number) => `$${(q / 1_000_000).toFixed(4)}`

  return (
    <div>
      <Title level={4} style={{ marginBottom: 24 }}>系统概览</Title>

      <Row gutter={[16, 16]}>
        <Col xs={12} lg={6}>
          <Card>
            <Statistic title="注册用户" value={data.user_count}
              prefix={<UserOutlined style={{ color: '#6366f1' }} />} />
          </Card>
        </Col>
        <Col xs={12} lg={6}>
          <Card>
            <Statistic title="活跃渠道" value={data.channel_count}
              prefix={<ApiOutlined style={{ color: '#22c55e' }} />} />
          </Card>
        </Col>
        <Col xs={12} lg={6}>
          <Card>
            <Statistic title="今日请求" value={data.today_requests}
              prefix={<ThunderboltOutlined style={{ color: '#f59e0b' }} />} />
          </Card>
        </Col>
        <Col xs={12} lg={6}>
          <Card>
            <Statistic title="今日消耗"
              value={quotaToUSD(data.today_cost)}
              prefix={<DollarOutlined style={{ color: '#ef4444' }} />} />
          </Card>
        </Col>
      </Row>

      <Card style={{ marginTop: 16 }} title="近 7 天请求量">
        <Line {...chartConfig} height={260} />
      </Card>
    </div>
  )
}
