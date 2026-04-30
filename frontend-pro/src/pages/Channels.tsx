import { useEffect, useState } from 'react'
import {
  Table, Button, Modal, Form, Input, Select, InputNumber,
  Tag, Space, Popconfirm, message, Typography, Card, Tooltip, Spin, Alert, Checkbox,
} from 'antd'
import { PlusOutlined, EditOutlined, DeleteOutlined, ThunderboltOutlined, SyncOutlined } from '@ant-design/icons'
import client from '../api/client'

const { Title } = Typography
const { TextArea } = Input

const CHANNEL_TYPES = [
  { value: 1,  label: 'OpenAI' },
  { value: 2,  label: 'Azure OpenAI' },
  { value: 3,  label: 'Anthropic Claude' },
  { value: 4,  label: 'Google Gemini' },
  { value: 5,  label: 'DeepSeek' },
  { value: 6,  label: '阿里通义千问' },
  { value: 9,  label: '字节豆包' },
  { value: 10, label: '智谱 GLM' },
  { value: 11, label: '自定义（OpenAI 格式）' },
]

const TYPE_COLOR: Record<number, string> = {
  1: 'blue', 2: 'cyan', 3: 'purple', 4: 'green',
  5: 'orange', 6: 'red', 9: 'magenta', 10: 'gold', 11: 'default',
}

// When fetching from a multi-provider service (e.g. OpenRouter),
// auto-filter by this prefix based on the selected channel type.
const TYPE_PREFIX: Record<number, string[]> = {
  1:  ['openai'],
  3:  ['anthropic'],
  4:  ['google'],
  5:  ['deepseek'],
  6:  ['qwen', 'alibaba'],
  9:  ['bytedance', 'doubao'],
  10: ['zhipu'],
}

// Friendly display names for known OpenRouter provider prefixes
const PROVIDER_LABEL: Record<string, string> = {
  openai: 'OpenAI', anthropic: 'Anthropic', google: 'Google',
  deepseek: 'DeepSeek', meta: 'Meta', 'meta-llama': 'Meta (Llama)',
  mistralai: 'Mistral', cohere: 'Cohere', qwen: 'Qwen (Alibaba)',
  moonshotai: '月之暗面 (Kimi)', perplexity: 'Perplexity',
  microsoft: 'Microsoft', nvidia: 'NVIDIA', amazon: 'Amazon',
  '01-ai': '01.AI', xai: 'xAI', poolside: 'Poolside',
  bytedance: 'ByteDance', zhipu: 'Zhipu', other: '其他',
}

export default function Channels() {
  const [data, setData] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<any>(null)
  const [testingId, setTestingId] = useState<number | null>(null)
  const [fetchingModels, setFetchingModels] = useState(false)
  const [form] = Form.useForm()

  // Provider picker state
  const [providerPickerOpen, setProviderPickerOpen] = useState(false)
  const [allFetchedModels, setAllFetchedModels] = useState<string[]>([])
  const [providerCount, setProviderCount] = useState<Record<string, number>>({})
  const [selectedProviders, setSelectedProviders] = useState<string[]>([])

  const fetchData = () => {
    setLoading(true)
    client.get('/admin/channels').then(r => setData(r.data.data)).finally(() => setLoading(false))
  }

  useEffect(() => { fetchData() }, [])

  const openCreate = () => {
    setEditing(null)
    form.resetFields()
    form.setFieldsValue({ type: 1, priority: 0, weight: 1, status: 1 })
    setModalOpen(true)
  }

  const openEdit = (record: any) => {
    setEditing(record)
    form.setFieldsValue(record)
    setModalOpen(true)
  }

  const handleFetchModels = async () => {
    const key = form.getFieldValue('key')
    const type = form.getFieldValue('type') || 1
    const baseUrl = form.getFieldValue('base_url') || ''
    if (!key) { message.warning('请先填写 API Key'); return }

    setFetchingModels(true)
    try {
      const { data } = await client.post('/admin/channels/fetch-models', { type, key, base_url: baseUrl })
      if (!data.models?.length) {
        message.warning('未获取到任何模型，请检查 Key 是否正确')
        return
      }

      const models: string[] = data.models
      const isMultiProvider = models.some((m: string) => m.includes('/'))
      const prefixes = TYPE_PREFIX[type]

      if (isMultiProvider && prefixes) {
        // Known channel type + multi-provider source (e.g. OpenRouter):
        // auto-filter to only this brand's models
        const filtered = models.filter((m: string) => {
          const prefix = m.replace(/^~/, '').split('/')[0].toLowerCase()
          return prefixes.includes(prefix)
        })
        if (filtered.length === 0) {
          message.warning(`该服务没有找到对应 ${CHANNEL_TYPES.find(t => t.value === type)?.label} 的模型`)
          return
        }
        form.setFieldValue('models', filtered.join(','))
        message.success(`已自动过滤，获取 ${filtered.length} 个模型`)
      } else if (isMultiProvider && type === 11) {
        // Custom type + multi-provider: show the picker
        const counts: Record<string, number> = data.provider_count || {}
        setAllFetchedModels(models)
        setProviderCount(counts)
        setSelectedProviders(Object.keys(counts))
        setProviderPickerOpen(true)
      } else {
        // Single-provider API: use all models as-is
        form.setFieldValue('models', models.join(','))
        message.success(`已获取 ${data.total} 个模型`)
      }
    } catch (e: any) {
      message.error('获取失败：' + (e.response?.data?.error || e.message))
    } finally {
      setFetchingModels(false)
    }
  }

  const applyProviderSelection = () => {
    const filtered = allFetchedModels.filter(m => {
      const prefix = m.includes('/') ? m.replace(/^~/, '').split('/')[0] : 'other'
      return selectedProviders.includes(prefix)
    })
    form.setFieldValue('models', filtered.join(','))
    message.success(`已选取 ${selectedProviders.length} 个提供商，共 ${filtered.length} 个模型`)
    setProviderPickerOpen(false)
  }

  const handleSave = async () => {
    const values = await form.validateFields()
    try {
      if (editing) {
        await client.put(`/admin/channels/${editing.id}`, values)
        message.success('更新成功')
      } else {
        await client.post('/admin/channels', values)
        message.success('创建成功')
      }
      setModalOpen(false)
      fetchData()
    } catch (e: any) {
      message.error(e.response?.data?.error || '操作失败')
    }
  }

  const handleDelete = async (id: number) => {
    await client.delete(`/admin/channels/${id}`)
    message.success('已删除')
    fetchData()
  }

  const handleTest = async (id: number) => {
    setTestingId(id)
    try {
      const { data: res } = await client.post(`/admin/channels/${id}/test`)
      if (res.success) message.success(`测试通过，响应时间 ${res.response_time}ms`)
      else message.error(`测试失败：${res.error}`)
      fetchData()
    } catch {
      message.error('测试请求出错')
    } finally {
      setTestingId(null)
    }
  }

  const totalSelected = selectedProviders.reduce((s, p) => s + (providerCount[p] || 0), 0)

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 60 },
    {
      title: '名称', dataIndex: 'name',
      render: (name: string, r: any) => (
        <Space>
          <span>{name}</span>
          {r.status === 0 && <Tag color="error">已禁用</Tag>}
          {r.error_count > 0 && <Tag color="warning">错误 {r.error_count}</Tag>}
        </Space>
      ),
    },
    {
      title: '类型', dataIndex: 'type',
      render: (t: number) => {
        const item = CHANNEL_TYPES.find(x => x.value === t)
        return <Tag color={TYPE_COLOR[t] || 'default'}>{item?.label || `类型${t}`}</Tag>
      },
    },
    { title: '优先级', dataIndex: 'priority', width: 70 },
    { title: '权重', dataIndex: 'weight', width: 70 },
    {
      title: '响应', dataIndex: 'response_time',
      render: (v: number) => v ? <Tag color={v < 1000 ? 'green' : v < 3000 ? 'orange' : 'red'}>{v}ms</Tag> : '-',
    },
    {
      title: '模型数', dataIndex: 'models',
      render: (v: string) => {
        if (!v || v === '*') return <Tag>全部</Tag>
        const count = v.split(',').filter(Boolean).length
        return <Tooltip title={v.slice(0, 200) + (v.length > 200 ? '…' : '')}><Tag>{count} 个</Tag></Tooltip>
      },
    },
    {
      title: '操作',
      render: (_: any, r: any) => (
        <Space>
          <Button size="small" icon={<ThunderboltOutlined />}
            loading={testingId === r.id} onClick={() => handleTest(r.id)}>测试</Button>
          <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(r)}>编辑</Button>
          <Popconfirm title="确认删除？" onConfirm={() => handleDelete(r.id)}>
            <Button size="small" danger icon={<DeleteOutlined />}>删除</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <Title level={4} style={{ margin: 0 }}>渠道管理</Title>
        <Space>
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>新建渠道</Button>
        </Space>
      </div>

      <Card>
        <Table rowKey="id" columns={columns} dataSource={data} loading={loading} pagination={{ pageSize: 20 }} />
      </Card>

      {/* Channel edit/create modal */}
      <Modal title={editing ? '编辑渠道' : '新建渠道'}
        open={modalOpen} onOk={handleSave} onCancel={() => setModalOpen(false)}
        okText="保存" cancelText="取消" width={560}
      >
        <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
          <Form.Item name="name" label="渠道名称" rules={[{ required: true }]}>
            <Input placeholder="例：OpenRouter - OpenAI" />
          </Form.Item>
          <Form.Item name="type" label="渠道类型" rules={[{ required: true }]}>
            <Select options={CHANNEL_TYPES} />
          </Form.Item>
          <Form.Item name="key" label="API Key" rules={[{ required: true }]}>
            <Input.Password placeholder="sk-..." />
          </Form.Item>
          <Form.Item name="base_url" label="Base URL（留空使用默认）">
            <Input placeholder="https://openrouter.ai/api/v1" />
          </Form.Item>
          <Form.Item label="支持的模型">
            <div style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
              <Button
                icon={fetchingModels ? <Spin size="small" /> : <SyncOutlined />}
                onClick={handleFetchModels}
                disabled={fetchingModels}
                size="small"
              >
                {fetchingModels ? '获取中…' : '从 API 自动获取'}
              </Button>
              <span style={{ color: '#999', fontSize: 12, lineHeight: '24px' }}>或手动填写，逗号分隔，* 表示全部</span>
            </div>
            <Form.Item name="models" noStyle>
              <TextArea rows={4} placeholder="点击上方按钮自动获取，或手动填写：gpt-4o,gpt-4o-mini" />
            </Form.Item>
          </Form.Item>
          <Form.Item name="priority" label="优先级（越大越优先）">
            <InputNumber min={0} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="weight" label="权重（同优先级时按权重随机选取）">
            <InputNumber min={1} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="model_mapping" label="模型映射"
            extra='JSON 格式，例：{"gpt-4":"openai/gpt-4o","claude-3":"anthropic/claude-opus-4-5"}'>
            <TextArea rows={3} placeholder='{"请求模型名": "上游模型名"}' />
          </Form.Item>
          <Form.Item name="status" label="状态">
            <Select options={[{ value: 1, label: '启用' }, { value: 0, label: '禁用' }]} />
          </Form.Item>
        </Form>
      </Modal>

      {/* Provider picker modal */}
      <Modal
        title="选择要包含的提供商"
        open={providerPickerOpen}
        onOk={applyProviderSelection}
        onCancel={() => setProviderPickerOpen(false)}
        okText={`确认（${totalSelected} 个模型）`}
        cancelText="取消"
        width={480}
      >
        <Alert
          message="获取到多个提供商的模型，请勾选要放入本渠道的提供商"
          type="info" showIcon style={{ marginBottom: 16 }}
        />
        <div style={{ maxHeight: 360, overflowY: 'auto' }}>
          <div style={{ marginBottom: 8, display: 'flex', gap: 8 }}>
            <Button size="small" onClick={() => setSelectedProviders(Object.keys(providerCount))}>全选</Button>
            <Button size="small" onClick={() => setSelectedProviders([])}>清空</Button>
          </div>
          {Object.entries(providerCount)
            .sort((a, b) => b[1] - a[1])
            .map(([prefix, count]) => (
              <div key={prefix} style={{ padding: '6px 0', borderBottom: '1px solid #f0f0f0', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Checkbox
                  checked={selectedProviders.includes(prefix)}
                  onChange={e => {
                    if (e.target.checked) setSelectedProviders(prev => [...prev, prefix])
                    else setSelectedProviders(prev => prev.filter(p => p !== prefix))
                  }}
                />
                <span style={{ flex: 1, fontWeight: 500 }}>
                  {PROVIDER_LABEL[prefix] || prefix}
                </span>
                <Tag>{count} 个模型</Tag>
              </div>
            ))}
        </div>
      </Modal>
    </div>
  )
}
