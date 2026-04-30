import { useEffect, useState } from 'react'
import { Table, Card, Typography, Tag, Input, Space, Button } from 'antd'
import { SearchOutlined, ReloadOutlined, DownloadOutlined } from '@ant-design/icons'
import { DatePicker } from 'antd'
import dayjs, { Dayjs } from 'dayjs'
import client from '../api/client'

const { Title } = Typography
const { RangePicker } = DatePicker

interface Filters {
  username: string
  model: string
  start_time: string
  end_time: string
}

export default function Logs() {
  const [data, setData] = useState<any[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [filters, setFilters] = useState<Filters>({ username: '', model: '', start_time: '', end_time: '' })
  const [dateRange, setDateRange] = useState<[Dayjs | null, Dayjs | null] | null>(null)

  const buildParams = (p: number, f: Filters) => ({
    page: p, page_size: 20,
    ...(f.username && { username: f.username }),
    ...(f.model && { model: f.model }),
    ...(f.start_time && { start_time: f.start_time }),
    ...(f.end_time && { end_time: f.end_time }),
  })

  const fetchData = (p = page, f = filters) => {
    setLoading(true)
    client.get('/admin/logs', { params: buildParams(p, f) })
      .then(r => { setData(r.data.data || []); setTotal(r.data.total) })
      .finally(() => setLoading(false))
  }

  useEffect(() => { fetchData() }, [page])

  const handleSearch = () => {
    setPage(1)
    fetchData(1)
  }

  const handleReset = () => {
    const empty: Filters = { username: '', model: '', start_time: '', end_time: '' }
    setFilters(empty)
    setDateRange(null)
    setPage(1)
    fetchData(1, empty)
  }

  const handleDateChange = (range: [Dayjs | null, Dayjs | null] | null) => {
    setDateRange(range)
    if (range && range[0] && range[1]) {
      setFilters(f => ({
        ...f,
        start_time: range[0]!.startOf('day').toISOString(),
        end_time: range[1]!.endOf('day').toISOString(),
      }))
    } else {
      setFilters(f => ({ ...f, start_time: '', end_time: '' }))
    }
  }

  const exportCSV = async () => {
    // Fetch all matching records (max 5000 for safety)
    const res = await client.get('/admin/logs', { params: { ...buildParams(1, filters), page_size: 5000 } })
    const rows: any[] = res.data.data || []
    const header = ['时间', '用户', '密钥名', '模型', '渠道', 'Prompt tokens', 'Completion tokens', '花费(USD)', '耗时(ms)', '状态码', '流式', 'IP']
    const lines = [
      header.join(','),
      ...rows.map(r => [
        dayjs(r.created_at).format('YYYY-MM-DD HH:mm:ss'),
        r.username,
        r.token_name,
        r.model_name,
        r.channel_name,
        r.prompt_tokens,
        r.completion_tokens,
        (r.quota / 1_000_000).toFixed(6),
        r.duration,
        r.status_code,
        r.is_stream ? '是' : '否',
        r.ip,
      ].join(',')),
    ]
    const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `logs_${dayjs().format('YYYYMMDD_HHmmss')}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const columns = [
    {
      title: '时间', dataIndex: 'created_at', width: 155,
      render: (v: string) => dayjs(v).format('MM-DD HH:mm:ss'),
    },
    { title: '用户', dataIndex: 'username', width: 90 },
    { title: '密钥名', dataIndex: 'token_name', width: 90 },
    {
      title: '模型', dataIndex: 'model_name', width: 170,
      render: (v: string) => <Tag color="blue">{v}</Tag>,
    },
    { title: '渠道', dataIndex: 'channel_name', width: 110 },
    {
      title: 'Prompt', dataIndex: 'prompt_tokens', width: 80,
      render: (v: number) => v?.toLocaleString() || 0,
    },
    {
      title: 'Completion', dataIndex: 'completion_tokens', width: 90,
      render: (v: number) => v?.toLocaleString() || 0,
    },
    {
      title: '花费', dataIndex: 'quota', width: 100,
      render: (v: number) => `$${(v / 1_000_000).toFixed(6)}`,
    },
    {
      title: '耗时', dataIndex: 'duration', width: 80,
      render: (v: number) => {
        const color = v < 1000 ? 'green' : v < 5000 ? 'orange' : 'red'
        return <Tag color={color}>{v}ms</Tag>
      },
    },
    {
      title: '状态', dataIndex: 'status_code', width: 65,
      render: (v: number) => <Tag color={v === 200 ? 'green' : 'red'}>{v}</Tag>,
    },
    {
      title: '流式', dataIndex: 'is_stream', width: 55,
      render: (v: boolean) => v ? <Tag color="cyan">是</Tag> : <Tag>否</Tag>,
    },
  ]

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16, alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <Title level={4} style={{ margin: 0 }}>请求日志</Title>
        <Space wrap>
          <Input
            placeholder="用户名筛选"
            prefix={<SearchOutlined />}
            style={{ width: 130 }}
            value={filters.username}
            onChange={e => setFilters(f => ({ ...f, username: e.target.value }))}
            onPressEnter={handleSearch}
          />
          <Input
            placeholder="模型名筛选"
            style={{ width: 130 }}
            value={filters.model}
            onChange={e => setFilters(f => ({ ...f, model: e.target.value }))}
            onPressEnter={handleSearch}
          />
          <RangePicker
            value={dateRange}
            onChange={handleDateChange as any}
            style={{ width: 220 }}
          />
          <Button icon={<SearchOutlined />} type="primary" onClick={handleSearch}>搜索</Button>
          <Button icon={<ReloadOutlined />} onClick={handleReset}>重置</Button>
          <Button icon={<DownloadOutlined />} onClick={exportCSV}>导出 CSV</Button>
        </Space>
      </div>

      <Card>
        <Table
          rowKey="id"
          columns={columns}
          dataSource={data}
          loading={loading}
          scroll={{ x: 1100 }}
          pagination={{ current: page, total, pageSize: 20, onChange: setPage, showSizeChanger: false }}
        />
      </Card>
    </div>
  )
}
