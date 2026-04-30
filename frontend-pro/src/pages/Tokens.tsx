import { useEffect, useState } from 'react'
import {
  Table, Button, Modal, Form, Input, Tag, Space,
  Popconfirm, message, Typography, Card, Tooltip, Switch, DatePicker,
  InputNumber, Divider, Alert, List, Badge,
} from 'antd'
import {
  PlusOutlined, CopyOutlined, DeleteOutlined,
  ThunderboltOutlined, DownloadOutlined,
} from '@ant-design/icons'
import dayjs from 'dayjs'
import client from '../api/client'

const { Title, Text } = Typography

function quotaDisplay(q: number) {
  if (q < 0) return <Tag>无限制</Tag>
  return `$${(q / 1_000_000).toFixed(4)}`
}

function copyText(text: string) {
  navigator.clipboard.writeText(text)
  message.success('已复制')
}

export default function Tokens() {
  const [data, setData] = useState<any[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [modelIds, setModelIds] = useState<string[]>([])
  const [modelsLoading, setModelsLoading] = useState(false)

  // Single create
  const [createOpen, setCreateOpen] = useState(false)
  const [createForm] = Form.useForm()

  // Batch create
  const [batchOpen, setBatchOpen] = useState(false)
  const [batchForm] = Form.useForm()
  const [batchLoading, setBatchLoading] = useState(false)
  const [batchResult, setBatchResult] = useState<any[] | null>(null)
  const [resultOpen, setResultOpen] = useState(false)

  const fetchData = (p = page) => {
    setLoading(true)
    client.get('/admin/tokens', { params: { page: p, page_size: 20 } })
      .then(r => { setData(r.data.data); setTotal(r.data.total) })
      .finally(() => setLoading(false))
  }

  useEffect(() => { fetchData() }, [page])

  const loadModelIds = async () => {
    if (modelIds.length > 0) return modelIds

    setModelsLoading(true)
    try {
      const { data: res } = await client.get('/user/models')
      const ids = (res.data || []).map((m: any) => m.id).filter(Boolean)
      setModelIds(ids)
      return ids
    } catch (e: any) {
      message.error(e.response?.data?.error || '获取模型列表失败')
      return []
    } finally {
      setModelsLoading(false)
    }
  }

  const selectAllModels = async (form: any) => {
    const ids = await loadModelIds()
    if (ids.length === 0) {
      message.warning('暂无可用模型')
      return
    }
    form.setFieldValue('models', ids.join(','))
    message.success(`已选择 ${ids.length} 个模型`)
  }

  const handleCreate = async () => {
    const values = await createForm.validateFields()
    try {
      await client.post('/admin/tokens', {
        ...values,
        quota: values.quota ? Number(values.quota) : -1,
      })
      message.success('密钥创建成功')
      setCreateOpen(false)
      createForm.resetFields()
      fetchData(1)
    } catch (e: any) {
      message.error(e.response?.data?.error || '创建失败')
    }
  }

  const handleBatchCreate = async () => {
    const values = await batchForm.validateFields()
    setBatchLoading(true)
    try {
      const { data: res } = await client.post('/admin/tokens/batch', {
        count: values.count,
        quota_usd: values.quota_usd || 0,
        expired_at: values.expired_at ? values.expired_at.toISOString() : null,
        models: values.models || '',
        prefix: values.prefix || '',
      })
      setBatchResult(res.data || [])
      setBatchOpen(false)
      batchForm.resetFields()
      setResultOpen(true)
      fetchData(1)
    } catch (e: any) {
      message.error(e.response?.data?.error || '批量生成失败')
    } finally {
      setBatchLoading(false)
    }
  }

  const downloadCSV = (tokens: any[]) => {
    const rows = ['name,key,quota_usd,expires_at']
    tokens.forEach(t => {
      const quota = t.quota < 0 ? '无限制' : (t.quota / 1_000_000).toFixed(4)
      const exp = t.expired_at ? dayjs(t.expired_at).format('YYYY-MM-DD') : '永不过期'
      rows.push(`"${t.name}","${t.key}","${quota}","${exp}"`)
    })
    const blob = new Blob(['﻿' + rows.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `batch_tokens_${dayjs().format('YYYYMMDD_HHmmss')}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const copyAllKeys = (tokens: any[]) => {
    navigator.clipboard.writeText(tokens.map(t => t.key).join('\n'))
    message.success(`已复制 ${tokens.length} 个密钥`)
  }

  const handleDelete = async (id: number) => {
    await client.delete(`/admin/tokens/${id}`)
    message.success('已删除')
    fetchData()
  }

  const handleToggle = async (id: number, status: number) => {
    await client.put(`/admin/tokens/${id}`, { status: status === 1 ? 0 : 1 })
    fetchData()
  }

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 60 },
    { title: '名称', dataIndex: 'name' },
    {
      title: '密钥', dataIndex: 'key',
      render: (key: string) => (
        <Space>
          <Text code style={{ fontSize: 12 }}>{key.slice(0, 18)}…</Text>
          <Tooltip title="复制完整密钥">
            <Button size="small" icon={<CopyOutlined />} onClick={() => copyText(key)} />
          </Tooltip>
        </Space>
      ),
    },
    {
      title: '归属', dataIndex: 'user',
      render: (u: any) => u?.username === '_batch_'
        ? <Tag color="purple">批量分发</Tag>
        : (u?.username || '-'),
    },
    {
      title: '额度', dataIndex: 'quota',
      render: (q: number, r: any) => (
        <span>
          {quotaDisplay(q)}
          {q >= 0 && (
            <Text type="secondary" style={{ fontSize: 12, marginLeft: 4 }}>
              / 已用 ${(r.used_quota / 1_000_000).toFixed(4)}
            </Text>
          )}
        </span>
      ),
    },
    {
      title: '过期时间', dataIndex: 'expired_at',
      render: (v: string) => v ? dayjs(v).format('YYYY-MM-DD') : <Tag>永不过期</Tag>,
    },
    {
      title: '状态', dataIndex: 'status',
      render: (s: number, r: any) => (
        <Switch checked={s === 1} checkedChildren="启用" unCheckedChildren="禁用"
          onChange={() => handleToggle(r.id, s)} />
      ),
    },
    {
      title: '操作',
      render: (_: any, r: any) => (
        <Popconfirm title="确认删除此密钥？" onConfirm={() => handleDelete(r.id)}>
          <Button size="small" danger icon={<DeleteOutlined />}>删除</Button>
        </Popconfirm>
      ),
    },
  ]

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <Title level={4} style={{ margin: 0 }}>API 密钥管理</Title>
        <Space>
          <Button
            icon={<ThunderboltOutlined />}
            onClick={() => { batchForm.resetFields(); setBatchOpen(true); void loadModelIds() }}
          >
            批量生成
          </Button>
          <Button
            type="primary" icon={<PlusOutlined />}
            onClick={() => { createForm.resetFields(); setCreateOpen(true); void loadModelIds() }}
          >
            新建密钥
          </Button>
        </Space>
      </div>

      <Card>
        <Table rowKey="id" columns={columns} dataSource={data} loading={loading}
          pagination={{ current: page, total, pageSize: 20, onChange: setPage }} />
      </Card>

      {/* Single create modal */}
      <Modal title="新建 API 密钥" open={createOpen} onOk={handleCreate}
        onCancel={() => setCreateOpen(false)} okText="创建" cancelText="取消">
        <Form form={createForm} layout="vertical" style={{ marginTop: 16 }}>
          <Form.Item name="name" label="名称" rules={[{ required: true }]}>
            <Input placeholder="描述性名称，如：生产环境" />
          </Form.Item>
          <Form.Item name="user_id" label="归属用户 ID（留空则归属当前管理员）">
            <Input type="number" placeholder="用户 ID" />
          </Form.Item>
          <Form.Item name="quota" label="额度上限（留空不限制，单位：quota 积分）">
            <Input type="number" placeholder="-1 表示不限制" />
          </Form.Item>
          <Form.Item label="允许的模型（逗号分隔，留空不限制）">
            <Space.Compact style={{ width: '100%' }}>
              <Form.Item name="models" noStyle>
                <Input placeholder="gpt-4o,claude-opus-4-5" />
              </Form.Item>
              <Button loading={modelsLoading} onClick={() => selectAllModels(createForm)}>
                全选模型
              </Button>
            </Space.Compact>
          </Form.Item>
          <Form.Item name="expired_at" label="过期时间（留空永不过期）">
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>

      {/* Batch create modal */}
      <Modal
        title="批量生成 API 密钥"
        open={batchOpen}
        onOk={handleBatchCreate}
        onCancel={() => setBatchOpen(false)}
        okText="生成"
        cancelText="取消"
        confirmLoading={batchLoading}
        width={480}
      >
        <Alert
          message="批量生成的密钥归属「批量分发」系统账号，可直接发给客户使用，无需注册"
          type="info" showIcon style={{ marginBottom: 16 }}
        />
        <Form form={batchForm} layout="vertical">
          <Form.Item name="count" label="生成数量" rules={[{ required: true, message: '请填写数量' }]}
            initialValue={10}>
            <InputNumber min={1} max={500} style={{ width: '100%' }} addonAfter="个" />
          </Form.Item>
          <Form.Item name="quota_usd" label="每个密钥额度（USD，留空或 0 表示不限制）">
            <InputNumber min={0} step={0.1} style={{ width: '100%' }} addonBefore="$" addonAfter="/ 个" />
          </Form.Item>
          <Form.Item name="expired_at" label="过期时间（留空永不过期）">
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item label="允许的模型（逗号分隔，留空不限制）">
            <Space.Compact style={{ width: '100%' }}>
              <Form.Item name="models" noStyle>
                <Input placeholder="gpt-4o,claude-opus-4-5" />
              </Form.Item>
              <Button loading={modelsLoading} onClick={() => selectAllModels(batchForm)}>
                全选模型
              </Button>
            </Space.Compact>
          </Form.Item>
          <Form.Item name="prefix" label="密钥名称前缀（可选）">
            <Input placeholder="批量密钥" />
          </Form.Item>
        </Form>
      </Modal>

      {/* Batch result modal */}
      <Modal
        title={`生成成功：${batchResult?.length ?? 0} 个密钥`}
        open={resultOpen}
        onCancel={() => { setResultOpen(false); setBatchResult(null) }}
        footer={[
          <Button key="copy" icon={<CopyOutlined />} onClick={() => batchResult && copyAllKeys(batchResult)}>
            复制全部密钥
          </Button>,
          <Button key="download" type="primary" icon={<DownloadOutlined />}
            onClick={() => batchResult && downloadCSV(batchResult)}>
            下载 CSV
          </Button>,
        ]}
        width={620}
      >
        {batchResult && (
          <>
            <div style={{ marginBottom: 12, color: '#888', fontSize: 13 }}>
              每个密钥额度：
              {batchResult[0]?.quota < 0
                ? '无限制'
                : `$${(batchResult[0]?.quota / 1_000_000).toFixed(4)}`}
              {batchResult[0]?.expired_at
                ? `  · 过期：${dayjs(batchResult[0].expired_at).format('YYYY-MM-DD')}`
                : '  · 永不过期'}
            </div>
            <div style={{ maxHeight: 360, overflowY: 'auto', border: '1px solid #f0f0f0', borderRadius: 8 }}>
              <List
                size="small"
                dataSource={batchResult}
                renderItem={(t: any) => (
                  <List.Item style={{ padding: '8px 16px' }}
                    extra={
                      <Button size="small" icon={<CopyOutlined />} onClick={() => copyText(t.key)}>
                        复制
                      </Button>
                    }
                  >
                    <Space>
                      <Badge status="success" />
                      <Text style={{ fontSize: 12 }}>{t.name}</Text>
                      <Text code style={{ fontSize: 11 }}>{t.key}</Text>
                    </Space>
                  </List.Item>
                )}
              />
            </div>
          </>
        )}
      </Modal>
    </div>
  )
}
