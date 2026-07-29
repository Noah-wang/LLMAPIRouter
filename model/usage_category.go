package model

import (
	"encoding/json"
	"io"
	"regexp"
	"strings"

	"github.com/QuantumNous/new-api/common"

	"github.com/gin-gonic/gin"
)

// 用量分类：回答"用户拿 token 做了什么事"。
//
// 设计约束（重要）：只落库分类标签，不落库任何 prompt 原文。
// 请求正文仅在内存中用于判定，判完即丢，不写入数据库、不写入日志。
const (
	CategoryCode      = "code"      // 写代码、调试、报错排查
	CategoryTranslate = "translate" // 翻译
	CategoryWriting   = "writing"   // 写作、润色、摘要
	CategoryData      = "data"      // 数据分析、SQL、表格
	CategoryQA        = "qa"        // 知识问答
	CategoryImage     = "image"     // 图像生成/编辑
	CategoryAudio     = "audio"     // 语音合成/转写
	CategoryEmbedding = "embedding" // 向量化、重排
	CategoryOther     = "other"     // 未命中任何规则
)

// UsageCategories 返回全部分类，供报表页展示固定顺序的维度
func UsageCategories() []string {
	return []string{
		CategoryCode,
		CategoryWriting,
		CategoryTranslate,
		CategoryData,
		CategoryQA,
		CategoryImage,
		CategoryAudio,
		CategoryEmbedding,
		CategoryOther,
	}
}

// 判定用的正文最大长度。只看开头一段足够分类，避免长上下文拖慢主链路。
const categoryScanLimit = 4000

var (
	// 代码块、常见编程符号
	codeFenceRegexp  = regexp.MustCompile("```")
	codeSymbolRegexp = regexp.MustCompile(`(?i)\b(func|function|def|class|import|const|let|var|return|public\s+static|#include|=>|::|\{\}|</\w+>)\b`)
	stackTraceRegexp = regexp.MustCompile(`(?i)(traceback|stack trace|exception|panic:|segmentation fault|nullpointerexception|at\s+\w+\.\w+\()`)
	sqlRegexp        = regexp.MustCompile(`(?i)\b(select\s+.+\s+from|insert\s+into|update\s+\w+\s+set|delete\s+from|group\s+by|join\s+\w+\s+on)\b`)
)

// 关键词规则表，按优先级从上到下匹配，命中即返回
var categoryKeywordRules = []struct {
	category string
	keywords []string
}{
	{CategoryTranslate, []string{
		"翻译", "译成", "translate", "translation", "翻譯",
		"中译英", "英译中", "译为", "转成中文", "转成英文",
	}},
	{CategoryCode, []string{
		"代码", "程式", "函数", "报错", "调试", "debug", "bug", "编译", "重构",
		"单元测试", "代碼", "接口实现", "算法", "写个脚本", "正则",
		"code", "refactor", "compile", "stacktrace", "typescript", "python",
		"golang", "java", "rust", "sql语句", "报错信息",
	}},
	{CategoryData, []string{
		"数据分析", "统计", "表格", "excel", "csv", "透视", "图表",
		"数据清洗", "sql", "查询语句", "报表", "指标", "同比", "环比",
	}},
	{CategoryWriting, []string{
		"写一篇", "写一份", "文案", "润色", "改写", "扩写", "缩写",
		"总结", "摘要", "提纲", "大纲", "标题", "小红书", "公众号",
		"邮件", "周报", "日报", "演讲稿", "简历",
		"summarize", "rewrite", "polish", "draft",
	}},
	{CategoryQA, []string{
		"什么是", "为什么", "怎么", "如何", "是否", "区别",
		"介绍一下", "解释", "推荐", "帮我查",
		"what is", "why ", "how to", "explain",
	}},
}

// ClassifyUsage 根据请求路径、模型名与请求正文判定用途分类。
// 任何一步失败都返回 CategoryOther，绝不阻断计费落库。
func ClassifyUsage(c *gin.Context, modelName string) string {
	if category := classifyByEndpoint(c, modelName); category != "" {
		return category
	}

	text := extractPromptText(c)
	if text == "" {
		return CategoryOther
	}
	return classifyByText(text)
}

// classifyByEndpoint 先按接口路径和模型名判定。
// 图像、音频、向量类请求的用途由接口本身决定，不必看正文。
func classifyByEndpoint(c *gin.Context, modelName string) string {
	path := ""
	if c != nil && c.Request != nil && c.Request.URL != nil {
		path = strings.ToLower(c.Request.URL.Path)
	}
	lowerModel := strings.ToLower(modelName)

	switch {
	case strings.Contains(path, "/images/"):
		return CategoryImage
	case strings.Contains(path, "/audio/"):
		return CategoryAudio
	case strings.Contains(path, "/embeddings"), strings.Contains(path, "/rerank"):
		return CategoryEmbedding
	}

	switch {
	case strings.Contains(lowerModel, "embedding"), strings.Contains(lowerModel, "rerank"):
		return CategoryEmbedding
	case strings.Contains(lowerModel, "-tts"), strings.Contains(lowerModel, "whisper"),
		strings.Contains(lowerModel, "speech"):
		return CategoryAudio
	case strings.Contains(lowerModel, "dall-e"), strings.Contains(lowerModel, "midjourney"),
		strings.Contains(lowerModel, "seedream"), strings.Contains(lowerModel, "banana"),
		strings.Contains(lowerModel, "-image"):
		return CategoryImage
	}

	return ""
}

// classifyByText 按关键词规则判定正文用途
func classifyByText(text string) string {
	lower := strings.ToLower(text)

	// 结构化特征比关键词更可靠，优先判定
	if codeFenceRegexp.MatchString(text) ||
		codeSymbolRegexp.MatchString(text) ||
		stackTraceRegexp.MatchString(text) {
		return CategoryCode
	}
	if sqlRegexp.MatchString(text) {
		return CategoryData
	}

	for _, rule := range categoryKeywordRules {
		for _, keyword := range rule.keywords {
			if strings.Contains(lower, keyword) {
				return rule.category
			}
		}
	}

	return CategoryOther
}

// extractPromptText 从已缓存的请求体中取出用户消息文本。
//
// 只读取 context 里已有的缓存，绝不触发一次新的 body 读取——
// 此时原始 Body 已被消费，重新读取既拿不到数据也可能干扰主链路。
func extractPromptText(c *gin.Context) string {
	if c == nil {
		return ""
	}
	if _, cached := c.Get(common.KeyBodyStorage); !cached {
		if _, legacy := c.Get(common.KeyRequestBody); !legacy {
			return ""
		}
	}

	seeker, err := common.GetRequestBody(c)
	if err != nil {
		return ""
	}
	reader, ok := seeker.(io.Reader)
	if !ok {
		return ""
	}
	raw, err := io.ReadAll(io.LimitReader(reader, categoryScanLimit))
	if err != nil || len(raw) == 0 {
		return ""
	}

	return promptTextFromJSON(raw)
}

// promptTextFromJSON 兼容 OpenAI chat、Anthropic messages、补全等多种请求体格式。
// 截断的 JSON 无法解析时退回按原始文本判定，保证长请求也能分类。
func promptTextFromJSON(raw []byte) string {
	var payload struct {
		Prompt   json.RawMessage `json:"prompt"`
		Input    json.RawMessage `json:"input"`
		System   json.RawMessage `json:"system"`
		Messages []struct {
			Role    string          `json:"role"`
			Content json.RawMessage `json:"content"`
		} `json:"messages"`
	}
	if err := json.Unmarshal(raw, &payload); err != nil {
		// 正文被 categoryScanLimit 截断时会走到这里，直接按裸文本判定
		return string(raw)
	}

	var builder strings.Builder
	for _, message := range payload.Messages {
		if message.Role == "assistant" {
			continue
		}
		builder.WriteString(flattenContent(message.Content))
		builder.WriteString("\n")
	}
	builder.WriteString(flattenContent(payload.Prompt))
	builder.WriteString(flattenContent(payload.Input))

	text := strings.TrimSpace(builder.String())
	if text == "" {
		return string(raw)
	}
	return text
}

// flattenContent 把 content 字段拍平成纯文本。
// content 可能是字符串，也可能是 [{"type":"text","text":"..."}] 这类多模态数组。
func flattenContent(raw json.RawMessage) string {
	if len(raw) == 0 {
		return ""
	}

	var asString string
	if err := json.Unmarshal(raw, &asString); err == nil {
		return asString
	}

	var asParts []struct {
		Type string `json:"type"`
		Text string `json:"text"`
	}
	if err := json.Unmarshal(raw, &asParts); err == nil {
		var builder strings.Builder
		for _, part := range asParts {
			if part.Text != "" {
				builder.WriteString(part.Text)
				builder.WriteString(" ")
			}
		}
		return builder.String()
	}

	var asStrings []string
	if err := json.Unmarshal(raw, &asStrings); err == nil {
		return strings.Join(asStrings, " ")
	}

	return ""
}
