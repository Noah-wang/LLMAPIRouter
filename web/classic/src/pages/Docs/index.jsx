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

import React, { useContext, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Card, Select, Tag, Typography } from '@douyinfe/semi-ui';
import {
  IconCode,
  IconCopy,
  IconDownload,
  IconKey,
  IconPlay,
  IconServer,
} from '@douyinfe/semi-icons';
import { useTranslation } from 'react-i18next';
import { API } from '../../helpers/api';
import { StatusContext } from '../../context/Status';
import {
  copy,
  getSystemName,
  showSuccess,
  showWarning,
} from '../../helpers';

const { Text, Title } = Typography;

const agentPlatforms = [
  {
    label: 'Mac Apple Silicon',
    platform: 'mac-arm64',
  },
  {
    label: 'Mac Intel',
    platform: 'mac-x64',
  },
  {
    label: 'Windows',
    platform: 'windows-x64',
  },
];

// 后端 controller/agent_download.go 的 defaultAgentModel 与此保持一致
const DEFAULT_AGENT_MODEL = 'GreenToken-Qwen3-32B';

// GreenToken 自有低碳模型排在首位，作为 OpenCode 启动器的默认选择
const preferredMainModels = [
  'GreenToken-Qwen3-32B',
  'kimi-k2.7-code',
  'kimi-k2.7-code-highspeed',
  'qwen3.7-max',
  'qwen3.7-plus',
  'deepseek-v4-pro',
];

const preferredSmallModels = [
  'GreenToken-Qwen3-32B',
  'deepseek-v4-flash',
  'qwen3.6-flash',
  'glm-4.5-air',
  'deepseek-chat',
];

const copyText = {
  zh: {
    heroEyebrow: 'Documentation',
    heroTitle: '接入模型、下载 Agent、开始编码',
    heroText:
      '把客户端指向 thebestai 网关，保留国产模型推荐，再给登录用户一个下载后就能带着自己 key 启动的编码 Agent。',
    getKey: '管理密钥',
    downloadAgent: '下载启动器',
    baseUrl: 'Base URL',
    quickStartTitle: '快速开始',
    quickStartText:
      '控制台里配置好上游和 API Key 后，这个文档页可以直接生成带当前 key 和模型的 OpenCode starter。',
    marketplaceTitle: '模型广场',
    modelTitle: '主流模型推荐',
    modelText:
      'OpenAI、Anthropic、Gemini 和国产模型都保留在同一组里展示，不做分类；其中国产模型价格按各家官方原价展示，不含限时优惠。',
    agentTitle: '一键编码 Agent',
    agentText:
      '登录后选择一个现有 API Key、主模型和小模型，下载的稳定压缩包里会直接写入这些配置，并带上可双击启动的 theBestAI 启动器。启动时如果本机缺少 Node，会先从国内镜像补一份便携运行时，再安装 OpenCode 并启动本地 Web Agent。',
    keySelect: '下载时使用的 API Key',
    mainModel: '主模型',
    smallModel: '小模型',
    loginHint:
      '请先登录。登录后下载的压缩包会自动带上你当前选择的 thebestai API Key 和模型。',
    noTokenHint:
      '当前账号还没有可用 API Key。先去控制台创建一个，再回来下载个性化启动器。',
    readyTag: '下载即带当前配置',
    genericTag: '登录后下载专属配置包',
    currentExperience: '当前使用体验',
    experienceItems: [
      '登录用户在文档页直接选择一个现有 API Key。',
      '下载的是更稳定的 zip 包，浏览器和聊天内置 WebView 对它的兼容性更好。',
      '解压后，Mac 双击 theBestAI启动器.command，Windows 双击 theBestAI启动器.cmd。',
      '启动器会写入主模型、小模型和当前 key。',
      '如果本机缺少 Node 或 OpenCode，会优先走国内镜像自动补齐，再启动本地 Web Agent。',
    ],
    nextStep:
      '启动器里保存的是 thebestai 中转站 API Key，不是上游供应商原始密钥。不要把下载文件转发给其他人。',
    apiTitle: 'OpenAI 兼容示例',
    apiText: '绝大多数 OpenAI SDK 只需要替换 baseURL 和 model。',
    opencodeTitle: 'OpenCode 配置模板',
    opencodeText: '下载包会把下面的配置写到本机 OpenCode 目录，并同步保存当前 Agent Key。',
    afterDownloadTitle: '下载后修改模型',
    afterDownloadText:
      '如果已经下载了启动器，后面想切换主模型或小模型，有两种方式：重新回到文档页下载一次，或者直接修改本机 opencode.json。下面是最直接的手改方法。',
    afterDownloadSteps: [
      'Mac 打开 ~/.config/opencode/opencode.json；Windows 打开 %USERPROFILE%\\.config\\opencode\\opencode.json。',
      '如果 Mac 双击启动器没有正常拉起，可以先进入解压目录，再执行 bash "./Mac-终端启动.sh"。',
      '把 model 改成新的主模型，把 small_model 改成新的小模型。',
      '在 provider.thebestai.models 里补上这两个模型名，然后重新启动 theBestAI 启动器。',
    ],
    terminalFallbackTitle: '终端兜底启动',
    terminalFallbackText:
      '如果双击启动器被系统拦截、默认打开到编辑器，或者没有自动拉起浏览器，就走终端命令。先解压 zip，再在对应目录里执行下面的命令。',
    terminalFallbackSteps: [
      '先把下载的 zip 解压到本地，不要在压缩包预览里直接点脚本。',
      'Mac 建议用 Terminal；Windows 建议用命令提示符或 PowerShell。',
      '命令执行成功后，浏览器应打开 http://127.0.0.1:4096。',
    ],
    copy: '复制',
    copied: '已复制到剪切板',
    optionalModels:
      '如果你的后台已经配置了对应上游，OpenAI、Anthropic、Gemini、DeepSeek、Kimi、Qwen、GLM、Doubao 都可以并存显示。这里的国产模型价格按各家官方原价整理，活动价与资源包折扣请以厂商控制台当日页面为准。',
    selectPlaceholder: '请选择',
    loadingPersonalization: '正在加载你的 key 和模型...',
    loadingFailed: '加载个性化 Agent 配置失败，请重新登录后重试。',
    downloadBlocked: '请先选择一个可用的 API Key，再下载个性化启动器。',
    loginToDownload: '先登录后再下载个性化启动器。',
    downloadPreparing: '正在准备下载包...',
    downloadFailed: '下载启动器失败，请稍后重试。',
  },
  en: {
    heroEyebrow: 'Documentation',
    heroTitle: 'Connect models, download an agent, start coding',
    heroText:
      'Point clients at thebestai, keep the Chinese-model recommendations, and let signed-in users download a coding agent that already carries their own key.',
    getKey: 'Manage keys',
    downloadAgent: 'Download launcher',
    baseUrl: 'Base URL',
    quickStartTitle: 'Quick start',
    quickStartText:
      'Once upstreams and API keys are configured, this page can generate an OpenCode starter that already includes the current key and selected models.',
    marketplaceTitle: 'Model marketplace',
    modelTitle: 'Recommended mainstream models',
    modelText:
      'Keep OpenAI, Anthropic, Gemini, and the Chinese providers visible in one shared list instead of splitting them into categories. The Chinese-model prices below follow the official list prices and exclude temporary promotions.',
    agentTitle: 'One-click coding agent',
    agentText:
      'After signing in, choose an existing API key, a main model, and a small model. The downloaded stable zip bundle already contains those values and includes a double-click theBestAI launcher. When needed, it self-bootstraps a portable Node runtime from a China-friendly mirror, installs OpenCode, and starts the local Web Agent.',
    keySelect: 'API key for download',
    mainModel: 'Main model',
    smallModel: 'Small model',
    loginHint:
      'Sign in first. The downloaded zip bundle will then include your selected thebestai API key and models automatically.',
    noTokenHint:
      'This account does not have an active API key yet. Create one in the console, then come back for a personalized launcher.',
    readyTag: 'Includes current config',
    genericTag: 'Sign in for a personalized starter',
    currentExperience: 'Current experience',
    experienceItems: [
      'Signed-in users choose an existing API key right on the docs page.',
      'The download is a more reliable zip bundle, which works better across browsers and embedded webviews.',
      'After extracting it, double-click theBestAI启动器.command on macOS or theBestAI启动器.cmd on Windows.',
      'The launcher writes the selected main model, small model, and current key.',
      'If Node or OpenCode is missing, the launcher fills it in through China-friendly mirrors before starting the local Web Agent.',
    ],
    nextStep:
      'The launcher stores a thebestai relay API key, not the original upstream provider key. Do not redistribute the downloaded file.',
    apiTitle: 'OpenAI-compatible example',
    apiText: 'Most OpenAI SDK clients only need a new baseURL and model.',
    opencodeTitle: 'OpenCode config template',
    opencodeText:
      'The starter writes this configuration into the local OpenCode directory and stores the current agent key alongside it.',
    afterDownloadTitle: 'Change models after download',
    afterDownloadText:
      'If you already downloaded the launcher and later want to switch the main model or the small model, either download a fresh launcher from this page or edit the local opencode.json directly. The manual route is below.',
    afterDownloadSteps: [
      'On macOS open ~/.config/opencode/opencode.json; on Windows open %USERPROFILE%\\.config\\opencode\\opencode.json.',
      'If the macOS launcher does not start normally, open Terminal in the extracted folder and run bash "./Mac-终端启动.sh".',
      'Change model to the new main model and small_model to the new small model.',
      'Add both model names under provider.thebestai.models, then restart theBestAI launcher.',
    ],
    terminalFallbackTitle: 'Terminal fallback',
    terminalFallbackText:
      'If double-click launch is blocked by the OS, opens in an editor, or does not bring up the browser automatically, use the terminal fallback commands below. Extract the zip first, then run the matching command in that folder.',
    terminalFallbackSteps: [
      'Extract the downloaded zip locally before running anything.',
      'Use Terminal on macOS, or Command Prompt / PowerShell on Windows.',
      'After a successful start, the browser should open http://127.0.0.1:4096.',
    ],
    copy: 'Copy',
    copied: 'Copied',
    optionalModels:
      'When the corresponding upstreams are configured, OpenAI, Anthropic, Gemini, DeepSeek, Kimi, Qwen, GLM, and Doubao can all stay visible together. The Chinese-model prices shown here follow the vendors official list prices; promo discounts and bundle pricing can change in each provider console.',
    selectPlaceholder: 'Select',
    loadingPersonalization: 'Loading your keys and models...',
    loadingFailed: 'Failed to load the personalized agent setup. Please sign in again and retry.',
    downloadBlocked: 'Choose an active API key before downloading the personalized launcher.',
    loginToDownload: 'Sign in before downloading a personalized launcher.',
    downloadPreparing: 'Preparing your launcher bundle...',
    downloadFailed: 'Failed to download the launcher bundle. Please retry.',
  },
};

function pick(value, language) {
  if (typeof value === 'string') return value;
  return value[language] || value.en || value.zh;
}

function findPreferredModel(models, preferredList) {
  for (const model of preferredList) {
    if (models.includes(model)) {
      return model;
    }
  }
  return models[0] || '';
}

function buildApiExample(baseUrl, model) {
  return `import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.THEBESTAI_API_KEY,
  baseURL: "${baseUrl}",
});

const response = await client.chat.completions.create({
  model: "${model}",
  messages: [
    { role: "user", content: "Write a short launch checklist." },
  ],
});

console.log(response.choices[0].message.content);`;
}

function buildOpenCodeExample(baseUrl, model, smallModel) {
  return `{
  "provider": {
    "thebestai": {
      "npm": "@ai-sdk/openai-compatible",
      "name": "thebestai Agent Relay",
      "options": {
        "baseURL": "${baseUrl}",
        "apiKey": "{env:THEBESTAI_AGENT_KEY}"
      },
      "models": {
        "${model}": { "name": "${model}" },
        "${smallModel}": { "name": "${smallModel}" }
      }
    }
  },
  "model": "thebestai/${model}",
  "small_model": "thebestai/${smallModel}"
}`;
}

function buildPostDownloadExample(mainModel, smallModel) {
  return `{
  "provider": {
    "thebestai": {
      "models": {
        "${mainModel}": { "name": "${mainModel}" },
        "${smallModel}": { "name": "${smallModel}" }
      }
    }
  },
  "model": "thebestai/${mainModel}",
  "small_model": "thebestai/${smallModel}"
}`;
}

function buildMacTerminalFallback() {
  return `cd ~/Downloads/thebestai-opencode-agent
bash "./Mac-终端启动.sh"`;
}

function buildWindowsTerminalFallback() {
  return `cd /d "%USERPROFILE%\\Downloads\\thebestai-opencode-agent"
theBestAI启动器.cmd`;
}

function buildDownloadUrl(serverAddress, platform, model, smallModel, tokenId) {
  const params = new URLSearchParams({
    project: 'opencode',
    platform,
    model,
    small_model: smallModel,
  });
  if (tokenId) {
    params.set('token_id', String(tokenId));
  }
  return `${serverAddress}/api/agent/download?${params.toString()}`;
}

function parseDownloadFilename(contentDisposition, fallbackName) {
  const raw = String(contentDisposition || '');
  const utf8Match = raw.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1]);
    } catch {
      return utf8Match[1];
    }
  }

  const asciiMatch = raw.match(/filename="([^"]+)"/i);
  if (asciiMatch?.[1]) {
    return asciiMatch[1];
  }

  return fallbackName;
}

const vendorMeta = {
  openai: { name: 'OpenAI', short: 'O', color: '#111827' },
  anthropic: { name: 'Anthropic', short: 'A', color: '#8B5E3C' },
  google: { name: 'Google', short: 'G', color: '#2563EB' },
  moonshot: { name: 'Moonshot AI', short: 'K', color: '#7C3AED' },
  deepseek: { name: 'DeepSeek', short: 'D', color: '#0F766E' },
  alibaba: { name: 'Alibaba Cloud', short: 'Q', color: '#EA580C' },
  zhipu: { name: 'Zhipu AI', short: 'Z', color: '#16A34A' },
  bytedance: { name: 'ByteDance', short: 'B', color: '#DC2626' },
  minimax: { name: 'MiniMax', short: 'M', color: '#DB2777' },
  other: { name: 'Other', short: '•', color: '#6B7280' },
};

const vendorOrder = [
  'openai',
  'anthropic',
  'google',
  'moonshot',
  'deepseek',
  'alibaba',
  'zhipu',
  'bytedance',
  'minimax',
  'other',
];

function classifyModelVendor(model) {
  const value = String(model || '').toLowerCase();

  if (value.startsWith('gpt') || value.startsWith('o1') || value.startsWith('o3') || value.startsWith('o4')) {
    return 'openai';
  }
  if (value.startsWith('claude')) {
    return 'anthropic';
  }
  if (value.startsWith('gemini')) {
    return 'google';
  }
  if (value.startsWith('kimi') || value.startsWith('moonshot')) {
    return 'moonshot';
  }
  if (value.startsWith('deepseek')) {
    return 'deepseek';
  }
  if (value.startsWith('qwen')) {
    return 'alibaba';
  }
  if (value.startsWith('glm')) {
    return 'zhipu';
  }
  if (value.startsWith('doubao') || value.startsWith('ark')) {
    return 'bytedance';
  }
  if (value.startsWith('minimax')) {
    return 'minimax';
  }
  return 'other';
}

function buildGroupedModelOptions(models) {
  const grouped = new Map();

  for (const model of models) {
    const vendorKey = classifyModelVendor(model);
    if (!grouped.has(vendorKey)) {
      grouped.set(vendorKey, []);
    }
    grouped.get(vendorKey).push(model);
  }

  const options = [];
  for (const vendorKey of vendorOrder) {
    const items = grouped.get(vendorKey);
    if (!items?.length) continue;

    const vendor = vendorMeta[vendorKey] || vendorMeta.other;
    items.forEach((model, index) => {
      options.push({
        value: model,
        label: model,
        searchText: `${model} ${vendor.name}`.toLowerCase(),
        vendorKey,
        vendorName: vendor.name,
        isFirstInGroup: index === 0,
      });
    });
  }

  return options;
}

function normalizeTokenOptions(payload) {
  const tokenItems = Array.isArray(payload) ? payload : payload?.items || [];
  return tokenItems
    .filter((token) => token?.status === 1)
    .map((token) => ({
      value: token.id,
      label: `${token.name} · ${token.key || '****'}`,
    }));
}

function CodeBlock({ code, label, language }) {
  const text = copyText[language];

  const handleCopy = async () => {
    if (await copy(code)) {
      showSuccess(text.copied);
    }
  };

  return (
    <div className='max-w-full overflow-hidden rounded-2xl border border-semi-color-border bg-semi-color-bg-1'>
      <div className='flex items-center justify-between border-b border-semi-color-border px-4 py-3'>
        <Text type='tertiary' className='!text-xs !font-semibold'>
          {label}
        </Text>
        <Button
          size='small'
          theme='borderless'
          icon={<IconCopy />}
          onClick={handleCopy}
        >
          {text.copy}
        </Button>
      </div>
      <pre className='m-0 max-w-full overflow-x-auto p-4 text-sm leading-6'>
        <code>{code}</code>
      </pre>
    </div>
  );
}

function SectionHeader({ icon, title, description }) {
  return (
    <div className='mb-5 flex items-start gap-3'>
      <div className='flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-950/40'>
        {icon}
      </div>
      <div className='min-w-0'>
        <Title heading={3} className='!mb-1'>
          {title}
        </Title>
        <Text type='secondary' className='block !leading-6'>
          {description}
        </Text>
      </div>
    </div>
  );
}

function VendorMark({ vendorKey, compact = false }) {
  const vendor = vendorMeta[vendorKey] || vendorMeta.other;
  const size = compact ? 18 : 20;

  return (
    <span
      className='inline-flex items-center justify-center rounded-full text-[11px] font-semibold text-white'
      style={{
        width: size,
        height: size,
        minWidth: size,
        backgroundColor: vendor.color,
      }}
    >
      {vendor.short}
    </span>
  );
}

const Docs = () => {
  const { i18n } = useTranslation();
  const [statusState] = useContext(StatusContext);
  const navigate = useNavigate();
  const language = i18n.language?.startsWith('zh') ? 'zh' : 'en';
  const text = copyText[language];
  const systemName = getSystemName();
  const serverAddress = (
    statusState?.status?.server_address ||
    localStorage.getItem('server_address') ||
    'https://thebestai.net'
  ).replace(/\/$/, '');
  const baseUrl = `${serverAddress}/v1`;
  const currentUser = useMemo(() => {
    try {
      const raw = localStorage.getItem('user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, []);
  const isLoggedIn = Boolean(currentUser?.id);

  const [tokenOptions, setTokenOptions] = useState([]);
  const [modelOptions, setModelOptions] = useState([]);
  const [selectedTokenId, setSelectedTokenId] = useState(null);
  const [selectedModel, setSelectedModel] = useState('');
  const [selectedSmallModel, setSelectedSmallModel] = useState('');
  const [loadingPersonalization, setLoadingPersonalization] = useState(false);
  const [downloadingPlatform, setDownloadingPlatform] = useState('');

  const effectiveMainModel =
    selectedModel ||
    findPreferredModel(modelOptions, preferredMainModels) ||
    DEFAULT_AGENT_MODEL;
  const effectiveSmallModel =
    selectedSmallModel ||
    findPreferredModel(modelOptions, preferredSmallModels) ||
    DEFAULT_AGENT_MODEL;

  const handleCopyBaseUrl = async () => {
    if (await copy(baseUrl)) {
      showSuccess(text.copied);
    }
  };

  useEffect(() => {
    const scrollToHash = () => {
      const id = window.location.hash.replace(/^#/, '');
      if (!id) return;

      const target = document.getElementById(id);
      if (target) {
        target.scrollIntoView({ block: 'start' });
      }
    };

    window.requestAnimationFrame(scrollToHash);
    window.addEventListener('hashchange', scrollToHash);
    return () => window.removeEventListener('hashchange', scrollToHash);
  }, []);

  useEffect(() => {
    if (!isLoggedIn) {
      return;
    }

    let active = true;

    const loadPersonalization = async () => {
      setLoadingPersonalization(true);
      try {
        const [tokenRes, modelRes] = await Promise.all([
          API.get('/api/token/?p=1&size=100'),
          API.get('/api/user/models'),
        ]);

        if (!active) return;

        const nextTokenOptions = normalizeTokenOptions(tokenRes.data?.data);
        const nextModels = Array.isArray(modelRes.data?.data)
          ? modelRes.data.data
          : [];

        setTokenOptions(nextTokenOptions);
        setModelOptions(nextModels);

        if (!selectedTokenId && nextTokenOptions.length > 0) {
          setSelectedTokenId(nextTokenOptions[0].value);
        }
        if (!selectedModel && nextModels.length > 0) {
          setSelectedModel(findPreferredModel(nextModels, preferredMainModels));
        }
        if (!selectedSmallModel && nextModels.length > 0) {
          setSelectedSmallModel(
            findPreferredModel(nextModels, preferredSmallModels),
          );
        }
      } catch (error) {
        if (active) {
          showWarning(text.loadingFailed);
        }
      } finally {
        if (active) {
          setLoadingPersonalization(false);
        }
      }
    };

    loadPersonalization();

    return () => {
      active = false;
    };
  }, [isLoggedIn, text.loadingFailed]);

  const handleDownload = async (platform) => {
    if (isLoggedIn && !selectedTokenId) {
      showWarning(text.downloadBlocked);
      return;
    }
    if (!isLoggedIn) {
      showWarning(text.loginToDownload);
      navigate('/login');
      return;
    }

    setDownloadingPlatform(platform);
    try {
      const response = await API.get(
        buildDownloadUrl(
          serverAddress,
          platform,
          effectiveMainModel,
          effectiveSmallModel,
          selectedTokenId,
        ),
        {
          responseType: 'blob',
          skipErrorHandler: true,
        },
      );

      const fallbackName = `thebestai-opencode-agent-${platform}.zip`;
      const filename = parseDownloadFilename(
        response.headers?.['content-disposition'],
        fallbackName,
      );

      const blob = new Blob([response.data], {
        type: response.data?.type || 'application/zip',
      });
      const objectUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(objectUrl);
    } catch (error) {
      let message = text.downloadFailed;
      const blob = error?.response?.data;
      if (blob instanceof Blob) {
        try {
          const raw = await blob.text();
          const parsed = JSON.parse(raw);
          message = parsed?.message || message;
        } catch {
          // ignore parse failure and fall back to generic copy
        }
      } else if (error?.response?.data?.message) {
        message = error.response.data.message;
      }
      showWarning(message);
    } finally {
      setDownloadingPlatform('');
    }
  };

  const groupedModelOptions = useMemo(
    () => buildGroupedModelOptions(modelOptions),
    [modelOptions],
  );

  const modelFilter = useMemo(
    () => (inputValue, option) => {
      const keyword = String(inputValue || '').trim().toLowerCase();
      if (!keyword) return true;

      return String(option?.searchText || option?.value || '')
        .toLowerCase()
        .includes(keyword);
    },
    [],
  );

  const renderModelOption = (renderProps) => {
    const {
      disabled,
      selected,
      focused,
      className,
      style,
      onMouseEnter,
      onClick,
      vendorKey,
      vendorName,
      value,
      isFirstInGroup,
    } = renderProps;

    const optionClassName = [
      'rounded-xl px-2 py-1 transition-colors',
      focused ? 'bg-semi-color-fill-0' : '',
      selected ? 'bg-blue-50 dark:bg-blue-950/30' : '',
      disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
      className,
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <div
        className={optionClassName}
        style={style}
        onClick={() => {
          if (!disabled) {
            onClick?.();
          }
        }}
        onMouseEnter={(event) => {
          if (!disabled) {
            onMouseEnter?.(event);
          }
        }}
      >
        {isFirstInGroup ? (
          <div className='mb-2 flex items-center gap-2 px-1 text-xs font-semibold text-semi-color-text-1'>
            <VendorMark vendorKey={vendorKey} compact />
            <span className='whitespace-nowrap'>{vendorName}</span>
            <span className='h-px flex-1 bg-semi-color-border' />
          </div>
        ) : null}
        <div className='flex items-center gap-2'>
          <VendorMark vendorKey={vendorKey} compact />
          <div className='min-w-0 flex-1'>
            <div className='truncate font-medium text-semi-color-text-0'>
              {value}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderModelSelectedItem = (optionNode) => (
    <div className='flex min-w-0 items-center gap-2'>
      <VendorMark vendorKey={optionNode?.vendorKey} compact />
      <span className='truncate'>{optionNode?.value || optionNode?.label}</span>
    </div>
  );

  return (
    <div className='min-h-screen overflow-x-hidden bg-semi-color-bg-0 pt-24'>
      <section className='border-b border-semi-color-border px-4 pb-16'>
        <div className='mx-auto grid max-w-6xl gap-8 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-end'>
          <div>
            <Tag color='blue' shape='circle' size='large'>
              {text.heroEyebrow}
            </Tag>
            <Title
              heading={1}
              className='!mt-6 !mb-4 max-w-3xl !text-5xl !font-bold !leading-tight md:!text-6xl'
            >
              {text.heroTitle}
            </Title>
            <Text type='secondary' className='block max-w-2xl !text-lg !leading-8'>
              {text.heroText}
            </Text>
            <div className='mt-8 flex flex-wrap gap-3'>
              <Link to='/console'>
                <Button
                  theme='solid'
                  type='primary'
                  size='large'
                  icon={<IconKey />}
                  className='!rounded-full'
                >
                  {text.getKey}
                </Button>
              </Link>
              <a href='#coding-agent'>
                <Button
                  size='large'
                  icon={<IconDownload />}
                  className='!rounded-full'
                >
                  {text.downloadAgent}
                </Button>
              </a>
            </div>
          </div>

          <Card className='!rounded-3xl'>
            <div className='mb-3 flex items-center gap-2'>
              <IconServer />
              <Text strong>{text.baseUrl}</Text>
            </div>
            <div className='flex items-center gap-2 rounded-2xl bg-semi-color-fill-0 p-2'>
              <code className='min-w-0 flex-1 truncate px-2 text-sm'>
                {baseUrl}
              </code>
              <Button
                type='primary'
                theme='borderless'
                icon={<IconCopy />}
                onClick={handleCopyBaseUrl}
              />
            </div>
            <div className='mt-4 flex flex-wrap gap-2'>
              <Tag color={isLoggedIn ? 'green' : 'grey'} shape='circle'>
                {isLoggedIn ? text.readyTag : text.genericTag}
              </Tag>
            </div>
          </Card>
        </div>
      </section>

      <section className='px-4 py-12'>
        <div className='mx-auto grid max-w-6xl gap-6 lg:grid-cols-[260px_minmax(0,1fr)]'>
          <aside className='hidden lg:block'>
            <div className='sticky top-24 rounded-3xl border border-semi-color-border bg-semi-color-bg-1 p-4'>
              {[
                ['quick-start', text.quickStartTitle],
                ['coding-agent', text.agentTitle],
                ['api-examples', text.apiTitle],
              ].map(([href, label]) => (
                <a
                  key={href}
                  href={`#${href}`}
                  className='block rounded-2xl px-3 py-2 text-sm font-semibold text-semi-color-text-1 hover:bg-semi-color-fill-0 hover:text-semi-color-primary'
                >
                  {label}
                </a>
              ))}
            </div>
          </aside>

          <div className='min-w-0 space-y-6'>
            <Card
              id='quick-start'
              className='max-w-full scroll-mt-24 overflow-hidden !rounded-3xl'
            >
              <SectionHeader
                icon={<IconPlay />}
                title={text.quickStartTitle}
                description={text.quickStartText}
              />
              <div className='grid gap-3 md:grid-cols-3'>
                {[
                  ['1', text.getKey, '/login'],
                  ['2', text.marketplaceTitle, '/pricing'],
                  ['3', text.agentTitle, '#coding-agent'],
                ].map(([step, label, href]) => (
                  <a
                    key={step}
                    href={href}
                    className='rounded-2xl border border-semi-color-border bg-semi-color-bg-0 p-4 transition-colors hover:border-semi-color-primary'
                  >
                    <Text type='tertiary' className='!text-xs !font-semibold'>
                      STEP {step}
                    </Text>
                    <div className='mt-2 font-semibold text-semi-color-text-0'>
                      {label}
                    </div>
                  </a>
                ))}
              </div>
            </Card>

            <Card
              id='coding-agent'
              className='max-w-full scroll-mt-24 overflow-hidden !rounded-3xl'
            >
              <SectionHeader
                icon={<IconDownload />}
                title={text.agentTitle}
                description={text.agentText}
              />

              <div className='rounded-2xl border border-semi-color-border bg-semi-color-bg-0 p-4'>
                {isLoggedIn ? (
                  <>
                    <div className='mb-4 flex flex-wrap items-center gap-2'>
                      <Tag color='green' shape='circle'>
                        {text.readyTag}
                      </Tag>
                      <Text type='secondary'>{text.loginHint}</Text>
                    </div>
                    <div className='grid gap-3 md:grid-cols-3'>
                      <div>
                        <Text type='tertiary' className='mb-2 block !text-xs !font-semibold'>
                          {text.keySelect}
                        </Text>
                        <Select
                          value={selectedTokenId}
                          optionList={tokenOptions}
                          placeholder={text.selectPlaceholder}
                          loading={loadingPersonalization}
                          onChange={setSelectedTokenId}
                        />
                      </div>
                      <div>
                        <Text type='tertiary' className='mb-2 block !text-xs !font-semibold'>
                          {text.mainModel}
                        </Text>
                        <Select
                          value={effectiveMainModel}
                          optionList={groupedModelOptions}
                          placeholder={text.selectPlaceholder}
                          loading={loadingPersonalization}
                          filter={modelFilter}
                          renderOptionItem={renderModelOption}
                          renderSelectedItem={renderModelSelectedItem}
                          onChange={setSelectedModel}
                        />
                      </div>
                      <div>
                        <Text type='tertiary' className='mb-2 block !text-xs !font-semibold'>
                          {text.smallModel}
                        </Text>
                        <Select
                          value={effectiveSmallModel}
                          optionList={groupedModelOptions}
                          placeholder={text.selectPlaceholder}
                          loading={loadingPersonalization}
                          filter={modelFilter}
                          renderOptionItem={renderModelOption}
                          renderSelectedItem={renderModelSelectedItem}
                          onChange={setSelectedSmallModel}
                        />
                      </div>
                    </div>
                    {tokenOptions.length === 0 && !loadingPersonalization ? (
                      <Text type='warning' className='mt-4 block !leading-6'>
                        {text.noTokenHint}
                      </Text>
                    ) : null}
                  </>
                ) : (
                  <div className='flex flex-wrap items-center gap-3'>
                    <Tag color='grey' shape='circle'>
                      {text.genericTag}
                    </Tag>
                    <Text type='secondary'>{text.loginHint}</Text>
                  </div>
                )}
              </div>

              <div className='mt-5 grid gap-3 md:grid-cols-3'>
                {agentPlatforms.map((item) => (
                  <Button
                    key={item.platform}
                    block
                    theme='solid'
                    type='primary'
                    size='large'
                    icon={<IconDownload />}
                    className='!rounded-2xl'
                    loading={downloadingPlatform === item.platform}
                    onClick={() => handleDownload(item.platform)}
                  >
                    {item.label}
                  </Button>
                ))}
              </div>

              <div className='mt-5 rounded-2xl bg-semi-color-fill-0 p-4'>
                <Text strong>{text.currentExperience}</Text>
                <ul className='mt-3 space-y-2 pl-5 text-semi-color-text-1'>
                  {text.experienceItems.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                <Text type='tertiary' className='mt-4 block !leading-6'>
                  {text.nextStep}
                </Text>
              </div>
            </Card>

            <Card
              id='api-examples'
              className='max-w-full scroll-mt-24 overflow-hidden !rounded-3xl'
            >
              <SectionHeader
                icon={<IconCode />}
                title={text.apiTitle}
                description={text.apiText}
              />
              <CodeBlock
                code={buildApiExample(baseUrl, effectiveSmallModel)}
                label={`${systemName} / Node.js`}
                language={language}
              />
            </Card>

            <Card className='max-w-full overflow-hidden !rounded-3xl'>
              <SectionHeader
                icon={<IconCode />}
                title={text.opencodeTitle}
                description={text.opencodeText}
              />
              <CodeBlock
                code={buildOpenCodeExample(
                  baseUrl,
                  effectiveMainModel,
                  effectiveSmallModel,
                )}
                label='opencode.json'
                language={language}
              />
            </Card>

            <Card className='max-w-full overflow-hidden !rounded-3xl'>
              <SectionHeader
                icon={<IconCode />}
                title={text.afterDownloadTitle}
                description={text.afterDownloadText}
              />
              <ul className='mb-5 space-y-2 pl-5 text-semi-color-text-1'>
                {text.afterDownloadSteps.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <CodeBlock
                code={buildPostDownloadExample(
                  effectiveMainModel,
                  effectiveSmallModel,
                )}
                label='opencode.json (edit after download)'
                language={language}
              />
            </Card>

            <Card className='max-w-full overflow-hidden !rounded-3xl'>
              <SectionHeader
                icon={<IconPlay />}
                title={text.terminalFallbackTitle}
                description={text.terminalFallbackText}
              />
              <ul className='mb-5 space-y-2 pl-5 text-semi-color-text-1'>
                {text.terminalFallbackSteps.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <div className='grid gap-4 md:grid-cols-2'>
                <CodeBlock
                  code={buildMacTerminalFallback()}
                  label='macOS / Terminal'
                  language={language}
                />
                <CodeBlock
                  code={buildWindowsTerminalFallback()}
                  label='Windows / Command Prompt'
                  language={language}
                />
              </div>
            </Card>
          </div>
        </div>
      </section>
    </div>
  );
};

export default Docs;
