/*
用量报表：按用户 / 分组 / 模型 / 用途聚合消费日志，并支持导出 CSV。

数据来源是 logs 表已有字段加上本地判定的用途分类，页面不展示、后端也不存储
任何 prompt 原文。
*/

import React, { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Card,
  DatePicker,
  Input,
  Select,
  Table,
  Tag,
  Typography,
} from '@douyinfe/semi-ui';
import { IconDownload, IconRefresh } from '@douyinfe/semi-icons';
import { API, showError, showSuccess } from '../../helpers';
import { useTranslation } from 'react-i18next';

const { Title, Text } = Typography;

const DIMENSION_LABELS = {
  user: '用户',
  group: '分组',
  model: '模型',
  category: '用途',
};

// 与后端 model/usage_category.go 的分类常量保持一致
const CATEGORY_LABELS = {
  code: '写代码',
  writing: '写作',
  translate: '翻译',
  data: '数据分析',
  qa: '知识问答',
  image: '图像',
  audio: '语音',
  embedding: '向量/重排',
  other: '其它',
};

const CATEGORY_COLORS = {
  code: 'blue',
  writing: 'violet',
  translate: 'cyan',
  data: 'orange',
  qa: 'green',
  image: 'pink',
  audio: 'purple',
  embedding: 'teal',
  other: 'grey',
};

const DEFAULT_RANGE_DAYS = 7;

const initialRange = () => {
  const end = new Date();
  const start = new Date(end.getTime() - DEFAULT_RANGE_DAYS * 24 * 3600 * 1000);
  return [start, end];
};

const UsageReport = () => {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [dimension, setDimension] = useState('category');
  const [range, setRange] = useState(initialRange);
  const [username, setUsername] = useState('');
  const [group, setGroup] = useState('');
  const [rows, setRows] = useState([]);

  // 把当前筛选条件拼成 query string，报表查询与导出复用同一份条件
  const buildQuery = useCallback(() => {
    const params = new URLSearchParams();
    if (Array.isArray(range) && range[0] && range[1]) {
      params.set('start_timestamp', String(Math.floor(range[0].getTime() / 1000)));
      params.set('end_timestamp', String(Math.floor(range[1].getTime() / 1000)));
    }
    if (username.trim()) params.set('username', username.trim());
    if (group.trim()) params.set('group', group.trim());
    return params;
  }, [range, username, group]);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const params = buildQuery();
      params.set('dimension', dimension);
      const res = await API.get(`/api/log/usage_report?${params.toString()}`);
      const { success, message, data } = res.data;
      if (!success) {
        showError(message);
        return;
      }
      setRows(data.rows || []);
    } catch (error) {
      showError(error.message);
    } finally {
      setLoading(false);
    }
  }, [buildQuery, dimension]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleExport = async () => {
    setExporting(true);
    try {
      const res = await API.get(
        `/api/log/usage_report/export?${buildQuery().toString()}`,
        { responseType: 'blob' },
      );
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.download = `usage-report-${Date.now()}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      showSuccess(t('导出成功'));
    } catch (error) {
      showError(error.message);
    } finally {
      setExporting(false);
    }
  };

  const renderDimension = (value) => {
    if (dimension !== 'category') {
      return value;
    }
    return (
      <Tag color={CATEGORY_COLORS[value] || 'grey'} shape='circle'>
        {t(CATEGORY_LABELS[value] || value)}
      </Tag>
    );
  };

  const columns = [
    {
      title: t(DIMENSION_LABELS[dimension] || dimension),
      dataIndex: 'dimension',
      render: renderDimension,
    },
    {
      title: t('调用次数'),
      dataIndex: 'request_count',
      sorter: (a, b) => a.request_count - b.request_count,
      render: (value) => value.toLocaleString(),
    },
    {
      title: t('输入 tokens'),
      dataIndex: 'prompt_tokens',
      render: (value) => value.toLocaleString(),
    },
    {
      title: t('输出 tokens'),
      dataIndex: 'completion_tokens',
      render: (value) => value.toLocaleString(),
    },
    {
      title: t('总 tokens'),
      dataIndex: 'total_tokens',
      sorter: (a, b) => a.total_tokens - b.total_tokens,
      render: (value) => (
        <Text strong>{value.toLocaleString()}</Text>
      ),
    },
    {
      title: t('涉及用户数'),
      dataIndex: 'user_count',
    },
  ];

  const totals = rows.reduce(
    (acc, row) => ({
      requests: acc.requests + (row.request_count || 0),
      tokens: acc.tokens + (row.total_tokens || 0),
    }),
    { requests: 0, tokens: 0 },
  );

  return (
    <div className='p-4'>
      <Card className='!rounded-2xl mb-4'>
        <Title heading={4} className='!mb-1'>
          {t('用量报表')}
        </Title>
        <Text type='tertiary' className='!text-sm'>
          {t('按用户、分组、模型与用途查看 token 消耗。仅统计分类结果，不记录请求原文。')}
        </Text>

        <div className='flex flex-wrap items-center gap-3 mt-4'>
          <Select
            value={dimension}
            onChange={setDimension}
            className='!w-36'
            optionList={Object.entries(DIMENSION_LABELS).map(([key, label]) => ({
              label: t(label),
              value: key,
            }))}
          />
          <DatePicker
            type='dateTimeRange'
            value={range}
            onChange={setRange}
            className='!w-96'
          />
          <Input
            value={username}
            onChange={setUsername}
            placeholder={t('用户名')}
            className='!w-40'
            showClear
          />
          <Input
            value={group}
            onChange={setGroup}
            placeholder={t('分组')}
            className='!w-32'
            showClear
          />
          <Button
            icon={<IconRefresh />}
            onClick={loadReport}
            loading={loading}
            className='!rounded-full'
          >
            {t('查询')}
          </Button>
          <Button
            theme='solid'
            type='primary'
            icon={<IconDownload />}
            onClick={handleExport}
            loading={exporting}
            className='!rounded-full'
          >
            {t('导出 CSV')}
          </Button>
        </div>

        <div className='flex gap-6 mt-4'>
          <div>
            <Text type='tertiary' className='!text-xs block'>
              {t('总调用次数')}
            </Text>
            <Text className='!text-xl !font-semibold'>
              {totals.requests.toLocaleString()}
            </Text>
          </div>
          <div>
            <Text type='tertiary' className='!text-xs block'>
              {t('总 tokens')}
            </Text>
            <Text className='!text-xl !font-semibold'>
              {totals.tokens.toLocaleString()}
            </Text>
          </div>
        </div>
      </Card>

      <Card className='!rounded-2xl'>
        <Table
          columns={columns}
          dataSource={rows}
          loading={loading}
          rowKey='dimension'
          pagination={false}
          empty={t('所选区间内没有数据')}
        />
      </Card>
    </div>
  );
};

export default UsageReport;
