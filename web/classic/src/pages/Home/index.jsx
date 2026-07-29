/*
Copyright (C) 2025 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/

import React, { useContext, useEffect, useState } from 'react';
import {
  Button,
  Typography,
  Input,
  ScrollList,
  ScrollItem,
  Tag,
} from '@douyinfe/semi-ui';
import { API, showError, copy, showSuccess } from '../../helpers';
import { useIsMobile } from '../../hooks/common/useIsMobile';
import { API_ENDPOINTS } from '../../constants/common.constant';
import { StatusContext } from '../../context/Status';
import { useActualTheme } from '../../context/Theme';
import { marked } from 'marked';
import { useTranslation } from 'react-i18next';
import {
  IconGithubLogo,
  IconPlay,
  IconFile,
  IconCopy,
  IconBolt,
  IconPulse,
  IconHistogram,
} from '@douyinfe/semi-icons';
import { Link } from 'react-router-dom';
import NoticeModal from '../../components/layout/NoticeModal';
import GreenTokenLogo from './GreenTokenLogo';
import './greentoken.css';
import {
  Moonshot,
  OpenAI,
  XAI,
  Zhipu,
  Volcengine,
  Cohere,
  Claude,
  Gemini,
  Suno,
  Minimax,
  Wenxin,
  Spark,
  Qingyan,
  DeepSeek,
  Qwen,
  Midjourney,
  Grok,
  AzureAI,
  Hunyuan,
  Xinference,
} from '@lobehub/icons';

const { Text, Title } = Typography;

/*
 * 主推的低碳模型。若后台别名有调整，改这里即可。
 */
const GREEN_MODEL = {
  name: 'GreenToken-Qwen3-32B',
  contextLabel: '32K',
};

/*
 * ⚠️ 首页展示的能效数据。
 * 当前为基于公开推理算力参数的估算值，用于横向比较，并非第三方认证的碳核算结果。
 * 拿到实测数据后请直接替换本区块，页面其余部分无需改动。
 */
const GREEN_METRICS = {
  energySaving: 62, // 相对同级稠密模型的推理能耗降幅（%）
  costSaving: 78, // 单位 token 成本降幅（%）
  firstTokenLatency: '0.4s', // 平均首字延迟
  // 对比条：数值为相对能耗指数，同级稠密模型记为 100
  compare: [
    { key: 'greentoken', label: '', value: 38, green: true },
    { key: 'dense', label: '同级稠密模型', value: 100, green: false },
  ],
};

// 除主推模型外，网关同时接入的主流最新模型
const MAINSTREAM_MODELS = [
  'claude-opus-5',
  'gpt-5.6-terra',
  'gemini-3.1-pro-preview',
  'claude-sonnet-5',
  'gpt-5.3-codex',
  'z-ai/glm-5.1',
  'moonshotai/kimi-k2.5',
  'x-ai/grok-4.20',
  'deepseek-v4-pro',
  'minimax/minimax-m2.7',
  'qwen/qwen3.6-plus',
  'nano-banana-pro',
];

const PROVIDER_ICONS = [
  <DeepSeek.Color size={40} />,
  <OpenAI size={40} />,
  <Claude.Color size={40} />,
  <Gemini.Color size={40} />,
  <Moonshot size={40} />,
  <Qwen.Color size={40} />,
  <Zhipu.Color size={40} />,
  <Grok size={40} />,
  <XAI size={40} />,
  <Volcengine.Color size={40} />,
  <Minimax.Color size={40} />,
  <Hunyuan.Color size={40} />,
  <Wenxin.Color size={40} />,
  <Spark.Color size={40} />,
  <Qingyan.Color size={40} />,
  <Cohere.Color size={40} />,
  <AzureAI.Color size={40} />,
  <Midjourney size={40} />,
  <Suno size={40} />,
  <Xinference.Color size={40} />,
];

const resolveDocsLink = (docsLink) => {
  const value = (docsLink || '').trim();
  if (!value || /^https?:\/\/docs\.newapi\.pro\/?$/i.test(value)) {
    return '/docs';
  }
  return value;
};

const Home = () => {
  const { t, i18n } = useTranslation();
  const [statusState] = useContext(StatusContext);
  const actualTheme = useActualTheme();
  const [homePageContentLoaded, setHomePageContentLoaded] = useState(false);
  const [homePageContent, setHomePageContent] = useState('');
  const [noticeVisible, setNoticeVisible] = useState(false);
  const [barsVisible, setBarsVisible] = useState(false);
  const isMobile = useIsMobile();
  const isDemoSiteMode = statusState?.status?.demo_site_enabled || false;
  const docsLink = resolveDocsLink(statusState?.status?.docs_link);
  const serverAddress =
    statusState?.status?.server_address || `${window.location.origin}`;
  const endpointItems = API_ENDPOINTS.map((e) => ({ value: e }));
  const [endpointIndex, setEndpointIndex] = useState(0);
  const isChinese = i18n.language.startsWith('zh');

  const displayHomePageContent = async () => {
    setHomePageContent(localStorage.getItem('home_page_content') || '');
    const res = await API.get('/api/home_page_content');
    const { success, message, data } = res.data;
    if (success) {
      let content = data;
      if (!data.startsWith('https://')) {
        content = marked.parse(data);
      }
      setHomePageContent(content);
      localStorage.setItem('home_page_content', content);

      // 如果内容是 URL，则发送主题模式
      if (data.startsWith('https://')) {
        const iframe = document.querySelector('iframe');
        if (iframe) {
          iframe.onload = () => {
            iframe.contentWindow.postMessage({ themeMode: actualTheme }, '*');
            iframe.contentWindow.postMessage({ lang: i18n.language }, '*');
          };
        }
      }
    } else {
      showError(message);
      setHomePageContent('加载首页内容失败...');
    }
    setHomePageContentLoaded(true);
  };

  const handleCopyBaseURL = async () => {
    const ok = await copy(serverAddress);
    if (ok) {
      showSuccess(t('已复制到剪切板'));
    }
  };

  const handleCopyModel = async () => {
    const ok = await copy(GREEN_MODEL.name);
    if (ok) {
      showSuccess(t('已复制到剪切板'));
    }
  };

  useEffect(() => {
    const checkNoticeAndShow = async () => {
      const lastCloseDate = localStorage.getItem('notice_close_date');
      const today = new Date().toDateString();
      if (lastCloseDate !== today) {
        try {
          const res = await API.get('/api/notice');
          const { success, data } = res.data;
          if (success && data && data.trim() !== '') {
            setNoticeVisible(true);
          }
        } catch (error) {
          console.error('获取公告失败:', error);
        }
      }
    };

    checkNoticeAndShow();
  }, []);

  useEffect(() => {
    displayHomePageContent().then();
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setEndpointIndex((prev) => (prev + 1) % endpointItems.length);
    }, 3000);
    return () => clearInterval(timer);
  }, [endpointItems.length]);

  // 对比条入场动画
  useEffect(() => {
    const timer = setTimeout(() => setBarsVisible(true), 350);
    return () => clearTimeout(timer);
  }, []);

  const pillars = [
    {
      icon: <IconPulse size='large' />,
      title: t('优先调度低碳模型'),
      desc: t(
        '同等任务质量下优先走高能效模型，把算力花在真正需要的推理上，而不是无谓的参数规模。',
      ),
    },
    {
      icon: <IconBolt size='large' />,
      title: t('缓存与上下文压缩'),
      desc: t(
        '命中缓存的请求不再重复烧算力，长上下文自动压缩，重复计算越少，能耗越低。',
      ),
    },
    {
      icon: <IconHistogram size='large' />,
      title: t('用量与能效透明可查'),
      desc: t(
        '每个密钥的 token 消耗都在控制台可查，配合能效系数即可估算这段用量对应的碳排。',
      ),
    },
  ];

  return (
    <div className='w-full overflow-x-hidden'>
      <NoticeModal
        visible={noticeVisible}
        onClose={() => setNoticeVisible(false)}
        isMobile={isMobile}
      />
      {homePageContentLoaded && homePageContent === '' ? (
        <div className='gt-home w-full overflow-x-hidden'>
          {/* ==================== Hero ==================== */}
          <div className='w-full min-h-[560px] md:min-h-[640px] relative overflow-x-hidden'>
            <div className='gt-glow gt-glow-mint' />
            <div className='gt-glow gt-glow-deep' />
            <div className='gt-glow gt-glow-amber' />

            <div className='flex items-center justify-center px-4 pt-24 pb-16 md:pt-28 md:pb-20'>
              <div className='flex flex-col items-center justify-center text-center max-w-4xl mx-auto w-full'>
                {/* 品牌标识 */}
                <div className='flex items-center gap-3 mb-6'>
                  <GreenTokenLogo size={isMobile ? 44 : 56} animated />
                  <span className='text-3xl md:text-4xl font-bold tracking-tight text-semi-color-text-0'>
                    Green
                    <span className='gt-gradient-text'>Token</span>
                  </span>
                </div>

                <div className='gt-badge mb-6'>
                  <span className='gt-badge-dot' />
                  {t('绿色低碳 · 大模型 API 网关')}
                </div>

                <h1
                  className={`text-4xl md:text-5xl lg:text-6xl font-bold text-semi-color-text-0 leading-tight ${isChinese ? 'tracking-wide' : ''}`}
                >
                  {t('每一个 Token')}
                  <br />
                  <span className='gt-gradient-text'>{t('都可以更低碳')}</span>
                </h1>

                <p className='text-base md:text-lg text-semi-color-text-1 mt-5 md:mt-6 max-w-2xl'>
                  {t(
                    '主推自研低碳模型，同时接入 Claude、GPT、Gemini 等主流最新模型。只需替换模型基址：',
                  )}
                </p>

                {/* BASE URL 与端点选择 */}
                <div className='flex flex-col md:flex-row items-center justify-center gap-4 w-full mt-5 md:mt-6 max-w-md'>
                  <Input
                    readonly
                    value={serverAddress}
                    className='flex-1 !rounded-full'
                    size={isMobile ? 'default' : 'large'}
                    suffix={
                      <div className='flex items-center gap-2'>
                        <ScrollList
                          bodyHeight={32}
                          style={{ border: 'unset', boxShadow: 'unset' }}
                        >
                          <ScrollItem
                            mode='wheel'
                            cycled={true}
                            list={endpointItems}
                            selectedIndex={endpointIndex}
                            onSelect={({ index }) => setEndpointIndex(index)}
                          />
                        </ScrollList>
                        <Button
                          type='primary'
                          onClick={handleCopyBaseURL}
                          icon={<IconCopy />}
                          className='!rounded-full'
                        />
                      </div>
                    }
                  />
                </div>

                {/* 操作按钮 */}
                <div className='flex flex-row gap-4 justify-center items-center mt-8'>
                  <Link to='/console'>
                    <Button
                      theme='solid'
                      type='primary'
                      size={isMobile ? 'default' : 'large'}
                      className='!rounded-3xl px-8 py-2'
                      icon={<IconPlay />}
                    >
                      {t('获取密钥')}
                    </Button>
                  </Link>
                  {isDemoSiteMode && statusState?.status?.version ? (
                    <Button
                      size={isMobile ? 'default' : 'large'}
                      className='flex items-center !rounded-3xl px-6 py-2'
                      icon={<IconGithubLogo />}
                    >
                      {statusState.status.version}
                    </Button>
                  ) : (
                    docsLink && (
                      <Button
                        size={isMobile ? 'default' : 'large'}
                        className='flex items-center !rounded-3xl px-6 py-2'
                        icon={<IconFile />}
                        onClick={() => window.open(docsLink, '_blank')}
                      >
                        {t('文档')}
                      </Button>
                    )
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* ==================== 主推低碳模型 ==================== */}
          <div className='w-full px-4 pb-20 md:pb-24'>
            <div className='max-w-5xl mx-auto'>
              <div className='gt-feature-card'>
                <div className='gt-feature-inner p-6 md:p-10'>
                  <div className='flex flex-col lg:flex-row gap-8 lg:gap-12'>
                    {/* 左：模型信息 */}
                    <div className='flex-1 min-w-0'>
                      <div className='flex flex-wrap items-center gap-3 mb-4'>
                        <Tag
                          color='green'
                          shape='circle'
                          size='large'
                          className='!font-medium'
                        >
                          {t('主推 · 低碳旗舰')}
                        </Tag>
                        <Tag color='orange' shape='circle' size='large'>
                          {GREEN_MODEL.contextLabel}
                        </Tag>
                      </div>

                      <div className='flex items-center gap-3 flex-wrap'>
                        <Title
                          heading={2}
                          className='!m-0 !font-mono !text-2xl md:!text-3xl'
                        >
                          {GREEN_MODEL.name}
                        </Title>
                        <Button
                          size='small'
                          icon={<IconCopy />}
                          onClick={handleCopyModel}
                          className='!rounded-full'
                        />
                      </div>

                      <p className='text-base text-semi-color-text-1 mt-4 leading-relaxed'>
                        {t(
                          '面向日常对话、代码补全与批量处理的高能效模型。同样的任务，用更少的算力跑完——省下来的不只是成本，还有电和碳排。',
                        )}
                      </p>

                      {/* 三项指标 */}
                      <div className='grid grid-cols-3 gap-4 mt-8'>
                        <div>
                          <div className='text-2xl md:text-3xl font-bold text-semi-color-text-0'>
                            ↓{GREEN_METRICS.energySaving}%
                          </div>
                          <Text type='tertiary' className='!text-xs md:!text-sm'>
                            {t('推理能耗')}
                          </Text>
                        </div>
                        <div>
                          <div className='text-2xl md:text-3xl font-bold text-semi-color-text-0'>
                            ↓{GREEN_METRICS.costSaving}%
                          </div>
                          <Text type='tertiary' className='!text-xs md:!text-sm'>
                            {t('单位成本')}
                          </Text>
                        </div>
                        <div>
                          <div className='text-2xl md:text-3xl font-bold text-semi-color-text-0'>
                            {GREEN_METRICS.firstTokenLatency}
                          </div>
                          <Text type='tertiary' className='!text-xs md:!text-sm'>
                            {t('首字延迟')}
                          </Text>
                        </div>
                      </div>

                      {/* 能耗对比条 */}
                      <div className='mt-8 space-y-4'>
                        <Text type='tertiary' className='!text-sm'>
                          {t('每百万 token 相对推理能耗')}
                        </Text>
                        {GREEN_METRICS.compare.map((row) => (
                          <div key={row.key}>
                            <div className='flex items-center justify-between mb-1.5'>
                              <Text
                                className={`!text-sm ${row.green ? '!font-semibold' : ''}`}
                              >
                                {row.green ? GREEN_MODEL.name : t(row.label)}
                              </Text>
                              <Text type='tertiary' className='!text-sm'>
                                {row.value}
                              </Text>
                            </div>
                            <div className='gt-bar-track'>
                              <div
                                className={`gt-bar-fill ${row.green ? 'gt-bar-green' : 'gt-bar-grey'}`}
                                style={{
                                  width: barsVisible ? `${row.value}%` : '0%',
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* 右：调用示例 */}
                    <div className='flex-1 min-w-0 flex flex-col justify-center'>
                      <div className='gt-code'>
                        <span className='gt-code-dim'>
                          # {t('把模型名换成低碳模型即可')}
                        </span>
                        {'\n'}
                        {'{'}
                        {'\n  '}
                        <span className='gt-code-key'>"base_url"</span>
                        {': '}
                        <span className='gt-code-str'>"{serverAddress}/v1"</span>
                        {',\n  '}
                        <span className='gt-code-key'>"model"</span>
                        {': '}
                        <span className='gt-code-str'>
                          "{GREEN_MODEL.name}"
                        </span>
                        {'\n}'}
                      </div>
                      <div className='mt-6 flex flex-wrap gap-3'>
                        <Link to='/console/token'>
                          <Button
                            theme='solid'
                            type='primary'
                            className='!rounded-3xl px-6'
                          >
                            {t('立即调用')}
                          </Button>
                        </Link>
                        <Link to='/pricing'>
                          <Button className='!rounded-3xl px-6'>
                            {t('查看价格')}
                          </Button>
                        </Link>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <Text
                type='tertiary'
                className='!text-xs block mt-4 text-center px-4'
              >
                {t(
                  '* 能耗与成本数据为基于公开推理算力参数的估算值，用于横向比较，不构成第三方认证的碳核算结果。',
                )}
              </Text>
            </div>
          </div>

          {/* ==================== 为什么更低碳 ==================== */}
          <div className='w-full px-4 pb-20 md:pb-24'>
            <div className='max-w-5xl mx-auto'>
              <div className='text-center mb-10'>
                <Title heading={3} className='!text-2xl md:!text-3xl'>
                  {t('省下来的算力，就是省下来的碳')}
                </Title>
                <Text type='tertiary' className='!text-base block mt-3'>
                  {t('低碳不是少用模型，而是让每一次调用都不浪费')}
                </Text>
              </div>
              <div className='grid grid-cols-1 md:grid-cols-3 gap-5'>
                {pillars.map((p) => (
                  <div key={p.title} className='gt-pillar'>
                    <div className='gt-pillar-icon'>{p.icon}</div>
                    <Title heading={5} className='!mb-2'>
                      {p.title}
                    </Title>
                    <Text type='tertiary' className='!text-sm leading-relaxed'>
                      {p.desc}
                    </Text>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* ==================== 主流模型 ==================== */}
          <div className='w-full px-4 pb-24 md:pb-28'>
            <div className='max-w-5xl mx-auto text-center'>
              <Title heading={3} className='!text-2xl md:!text-3xl'>
                {t('主流最新模型，一个网关全都有')}
              </Title>
              <Text type='tertiary' className='!text-base block mt-3'>
                {t(
                  '低碳模型跑日常，旗舰模型攻难题——同一个密钥，同一个基址，随时切换。',
                )}
              </Text>

              <div className='flex flex-wrap items-center justify-center gap-2.5 mt-8 max-w-3xl mx-auto'>
                {MAINSTREAM_MODELS.map((m) => (
                  <span key={m} className='gt-model-chip'>
                    {m}
                  </span>
                ))}
                <Link to='/pricing'>
                  <span className='gt-model-chip !font-semibold'>
                    {t('全部模型 →')}
                  </span>
                </Link>
              </div>

              <div className='flex flex-wrap items-center justify-center gap-4 md:gap-6 lg:gap-8 mt-12 px-4'>
                {PROVIDER_ICONS.map((icon, idx) => (
                  <div
                    key={idx}
                    className='w-8 h-8 sm:w-10 sm:h-10 md:w-12 md:h-12 flex items-center justify-center'
                  >
                    {icon}
                  </div>
                ))}
                <div className='w-8 h-8 sm:w-10 sm:h-10 md:w-12 md:h-12 flex items-center justify-center'>
                  <Text className='!text-lg sm:!text-xl md:!text-2xl font-bold'>
                    30+
                  </Text>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className='overflow-x-hidden w-full'>
          {homePageContent.startsWith('https://') ? (
            <iframe
              src={homePageContent}
              className='w-full h-screen border-none'
            />
          ) : (
            <div
              className='mt-[60px]'
              dangerouslySetInnerHTML={{ __html: homePageContent }}
            />
          )}
        </div>
      )}
    </div>
  );
};

export default Home;
