package model

// ModelInfo is the full metadata for a model shown in the UI.
type ModelInfo struct {
	ID            string   `json:"id"`
	Name          string   `json:"name"`
	Provider      string   `json:"provider"`
	Description   string   `json:"description"`
	ContextWindow int      `json:"context_window"`
	MaxOutput     int      `json:"max_output"`
	InputPrice    float64  `json:"input_price"`  // USD per 1M tokens
	OutputPrice   float64  `json:"output_price"` // USD per 1M tokens
	Tags          []string `json:"tags"`
	Released      int      `json:"released"`  // YYYYMM, e.g. 202405 = May 2024
	Available     bool     `json:"available"` // has a matching active channel
}

// ModelRegistry is the built-in catalogue of all supported models.
var ModelRegistry = []ModelInfo{
	// ── OpenAI ────────────────────────────────────────────────────────────────
	{
		ID: "o3-mini", Name: "o3-mini", Provider: "OpenAI",
		Description:   "OpenAI 推理模型，擅长数学、科学、编程等复杂推理任务",
		ContextWindow: 200000, MaxOutput: 100000,
		InputPrice: 1.1, OutputPrice: 4.4, Released: 202501,
		Tags: []string{"推理", "数学", "编程"},
	},
	{
		ID: "o1", Name: "o1", Provider: "OpenAI",
		Description:   "OpenAI 深度推理旗舰，解决复杂多步骤问题",
		ContextWindow: 200000, MaxOutput: 100000,
		InputPrice: 15, OutputPrice: 60, Released: 202409,
		Tags: []string{"推理", "旗舰"},
	},
	{
		ID: "gpt-4o-mini", Name: "GPT-4o Mini", Provider: "OpenAI",
		Description:   "轻量版 GPT-4o，价格极低，适合高频调用",
		ContextWindow: 128000, MaxOutput: 16384,
		InputPrice: 0.15, OutputPrice: 0.6, Released: 202407,
		Tags: []string{"快速", "经济"},
	},
	{
		ID: "gpt-4o", Name: "GPT-4o", Provider: "OpenAI",
		Description:   "OpenAI 旗舰多模态模型，支持文字、图片、语音，速度与能力兼顾",
		ContextWindow: 128000, MaxOutput: 16384,
		InputPrice: 2.5, OutputPrice: 10, Released: 202405,
		Tags: []string{"多模态", "长上下文", "推荐"},
	},
	{
		ID: "text-embedding-3-large", Name: "Embedding 3 Large", Provider: "OpenAI",
		Description:   "高维度文本向量模型，适合语义搜索和 RAG",
		ContextWindow: 8191, MaxOutput: 0,
		InputPrice: 0.13, OutputPrice: 0, Released: 202401,
		Tags: []string{"嵌入"},
	},
	{
		ID: "text-embedding-3-small", Name: "Embedding 3 Small", Provider: "OpenAI",
		Description:   "轻量嵌入模型，性价比极高",
		ContextWindow: 8191, MaxOutput: 0,
		InputPrice: 0.02, OutputPrice: 0, Released: 202401,
		Tags: []string{"嵌入"},
	},
	{
		ID: "gpt-4-turbo", Name: "GPT-4 Turbo", Provider: "OpenAI",
		Description:   "GPT-4 增强版，支持视觉输入，128K 上下文",
		ContextWindow: 128000, MaxOutput: 4096,
		InputPrice: 10, OutputPrice: 30, Released: 202311,
		Tags: []string{"多模态", "长上下文"},
	},
	{
		ID: "gpt-3.5-turbo", Name: "GPT-3.5 Turbo", Provider: "OpenAI",
		Description:   "经典快速模型，适合简单问答和内容生成",
		ContextWindow: 16385, MaxOutput: 4096,
		InputPrice: 0.5, OutputPrice: 1.5, Released: 202203,
		Tags: []string{"快速", "经济"},
	},

	// ── Anthropic ─────────────────────────────────────────────────────────────
	{
		ID: "claude-opus-4-5", Name: "Claude Opus 4.5", Provider: "Anthropic",
		Description:   "Anthropic 最强旗舰，卓越的推理、分析与长文能力",
		ContextWindow: 200000, MaxOutput: 32000,
		InputPrice: 15, OutputPrice: 75, Released: 202507,
		Tags: []string{"旗舰", "长上下文", "写作"},
	},
	{
		ID: "claude-sonnet-4-5", Name: "Claude Sonnet 4.5", Provider: "Anthropic",
		Description:   "性能与速度最佳平衡点，日常编程与写作首选",
		ContextWindow: 200000, MaxOutput: 16000,
		InputPrice: 3, OutputPrice: 15, Released: 202502,
		Tags: []string{"推荐", "编程", "写作"},
	},
	{
		ID: "claude-haiku-4-5", Name: "Claude Haiku 4.5", Provider: "Anthropic",
		Description:   "极速轻量，适合高频简单任务",
		ContextWindow: 200000, MaxOutput: 8096,
		InputPrice: 0.8, OutputPrice: 4, Released: 202502,
		Tags: []string{"快速", "经济"},
	},
	{
		ID: "claude-3-5-sonnet-20241022", Name: "Claude 3.5 Sonnet", Provider: "Anthropic",
		Description:   "上一代 Sonnet，稳定成熟，编程与分析能力强",
		ContextWindow: 200000, MaxOutput: 8096,
		InputPrice: 3, OutputPrice: 15, Released: 202410,
		Tags: []string{"编程", "分析"},
	},
	{
		ID: "claude-3-5-haiku-20241022", Name: "Claude 3.5 Haiku", Provider: "Anthropic",
		Description:   "Claude 3.5 系列最快模型",
		ContextWindow: 200000, MaxOutput: 8096,
		InputPrice: 0.8, OutputPrice: 4, Released: 202411,
		Tags: []string{"快速"},
	},
	{
		ID: "claude-3-opus-20240229", Name: "Claude 3 Opus", Provider: "Anthropic",
		Description:   "Claude 3 旗舰，复杂任务可靠选择",
		ContextWindow: 200000, MaxOutput: 4096,
		InputPrice: 15, OutputPrice: 75, Released: 202403,
		Tags: []string{"旗舰"},
	},
	{
		ID: "claude-3-haiku-20240307", Name: "Claude 3 Haiku", Provider: "Anthropic",
		Description:   "Claude 3 轻量版，速度极快，价格亲民",
		ContextWindow: 200000, MaxOutput: 4096,
		InputPrice: 0.25, OutputPrice: 1.25, Released: 202403,
		Tags: []string{"快速", "经济"},
	},

	// ── Google ────────────────────────────────────────────────────────────────
	{
		ID: "gemini-2.0-flash", Name: "Gemini 2.0 Flash", Provider: "Google",
		Description:   "Google 最新 Flash 模型，速度快、多模态，价格低",
		ContextWindow: 1048576, MaxOutput: 8192,
		InputPrice: 0.1, OutputPrice: 0.4, Released: 202502,
		Tags: []string{"快速", "多模态", "超长上下文"},
	},
	{
		ID: "gemini-2.0-flash-lite", Name: "Gemini 2.0 Flash Lite", Provider: "Google",
		Description:   "极致轻量版，适合大批量低成本任务",
		ContextWindow: 1048576, MaxOutput: 8192,
		InputPrice: 0.075, OutputPrice: 0.3, Released: 202502,
		Tags: []string{"经济", "快速"},
	},
	{
		ID: "gemini-1.5-pro", Name: "Gemini 1.5 Pro", Provider: "Google",
		Description:   "超长上下文旗舰，支持 200 万 token 输入",
		ContextWindow: 2097152, MaxOutput: 8192,
		InputPrice: 1.25, OutputPrice: 5, Released: 202402,
		Tags: []string{"超长上下文", "多模态"},
	},
	{
		ID: "gemini-1.5-flash", Name: "Gemini 1.5 Flash", Provider: "Google",
		Description:   "快速多模态模型，长上下文与低价格兼顾",
		ContextWindow: 1048576, MaxOutput: 8192,
		InputPrice: 0.075, OutputPrice: 0.3, Released: 202405,
		Tags: []string{"快速", "多模态"},
	},

	// ── DeepSeek ──────────────────────────────────────────────────────────────
	{
		ID: "deepseek-reasoner", Name: "DeepSeek R1", Provider: "DeepSeek",
		Description:   "深度推理模型，数学竞赛和复杂逻辑领域表现突出",
		ContextWindow: 64000, MaxOutput: 8192,
		InputPrice: 0.55, OutputPrice: 2.19, Released: 202501,
		Tags: []string{"推理", "数学", "国产"},
	},
	{
		ID: "deepseek-chat", Name: "DeepSeek V3", Provider: "DeepSeek",
		Description:   "国产顶级通用大模型，性能媲美 GPT-4，价格极低",
		ContextWindow: 64000, MaxOutput: 8192,
		InputPrice: 0.14, OutputPrice: 0.28, Released: 202412,
		Tags: []string{"国产", "经济", "推荐"},
	},

	// ── 阿里通义 ──────────────────────────────────────────────────────────────
	{
		ID: "qwen-max", Name: "通义千问 Max", Provider: "阿里云",
		Description:   "阿里最强通用模型，中文理解与生成能力出色",
		ContextWindow: 32768, MaxOutput: 8192,
		InputPrice: 2.4, OutputPrice: 9.6, Released: 202401,
		Tags: []string{"国产", "中文"},
	},
	{
		ID: "qwen-plus", Name: "通义千问 Plus", Provider: "阿里云",
		Description:   "性能与价格平衡，适合中文内容生成",
		ContextWindow: 131072, MaxOutput: 8192,
		InputPrice: 0.8, OutputPrice: 2, Released: 202404,
		Tags: []string{"国产", "中文"},
	},
	{
		ID: "qwen-turbo", Name: "通义千问 Turbo", Provider: "阿里云",
		Description:   "轻量快速，适合高频中文任务",
		ContextWindow: 131072, MaxOutput: 8192,
		InputPrice: 0.3, OutputPrice: 0.6, Released: 202312,
		Tags: []string{"国产", "快速", "经济"},
	},

	// ── 字节豆包 ──────────────────────────────────────────────────────────────
	{
		ID: "doubao-pro-32k", Name: "豆包 Pro 32K", Provider: "字节跳动",
		Description:   "字节跳动旗舰模型，中文创作与对话能力强",
		ContextWindow: 32768, MaxOutput: 4096,
		InputPrice: 0.8, OutputPrice: 1, Released: 202407,
		Tags: []string{"国产", "中文"},
	},
	{
		ID: "doubao-lite-32k", Name: "豆包 Lite 32K", Provider: "字节跳动",
		Description:   "轻量版豆包，速度快，适合简单任务",
		ContextWindow: 32768, MaxOutput: 4096,
		InputPrice: 0.3, OutputPrice: 0.4, Released: 202407,
		Tags: []string{"国产", "快速"},
	},

	// ── 智谱 ──────────────────────────────────────────────────────────────────
	{
		ID: "glm-4-flash", Name: "GLM-4 Flash", Provider: "智谱 AI",
		Description:   "智谱极速版，当前免费开放",
		ContextWindow: 128000, MaxOutput: 4096,
		InputPrice: 0, OutputPrice: 0, Released: 202406,
		Tags: []string{"国产", "免费"},
	},
	{
		ID: "glm-4", Name: "GLM-4", Provider: "智谱 AI",
		Description:   "智谱 AI 旗舰模型，多语言理解能力强",
		ContextWindow: 128000, MaxOutput: 4096,
		InputPrice: 0.1, OutputPrice: 0.1, Released: 202401,
		Tags: []string{"国产", "中文"},
	},
}

// ModelRegistryMap for O(1) lookup by ID.
var ModelRegistryMap map[string]*ModelInfo

func init() {
	ModelRegistryMap = make(map[string]*ModelInfo, len(ModelRegistry))
	for i := range ModelRegistry {
		ModelRegistryMap[ModelRegistry[i].ID] = &ModelRegistry[i]
	}
}
