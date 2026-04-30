package model

import (
	"strings"
	"time"

	"gorm.io/gorm"
)

const (
	ChannelTypeOpenAI   = 1
	ChannelTypeAzure    = 2
	ChannelTypeClaude   = 3
	ChannelTypeGemini   = 4
	ChannelTypeDeepSeek = 5
	ChannelTypeTongyi   = 6
	ChannelTypeDoubao   = 9
	ChannelTypeZhipu    = 10
	ChannelTypeCustom   = 11
)

var ChannelDefaultBaseURL = map[int]string{
	ChannelTypeOpenAI:   "https://api.openai.com",
	ChannelTypeClaude:   "https://api.anthropic.com",
	ChannelTypeGemini:   "https://generativelanguage.googleapis.com",
	ChannelTypeDeepSeek: "https://api.deepseek.com",
	ChannelTypeTongyi:   "https://dashscope.aliyuncs.com/compatible-mode",
	ChannelTypeDoubao:   "https://ark.cn-beijing.volces.com/api/v3",
	ChannelTypeZhipu:    "https://open.bigmodel.cn/api/paas/v4",
}

var ChannelTypeName = map[int]string{
	ChannelTypeOpenAI:   "OpenAI",
	ChannelTypeAzure:    "Azure OpenAI",
	ChannelTypeClaude:   "Anthropic Claude",
	ChannelTypeGemini:   "Google Gemini",
	ChannelTypeDeepSeek: "DeepSeek",
	ChannelTypeTongyi:   "阿里通义千问",
	ChannelTypeDoubao:   "字节豆包",
	ChannelTypeZhipu:    "智谱 GLM",
	ChannelTypeCustom:   "自定义",
}

type Channel struct {
	ID           uint           `gorm:"primarykey" json:"id"`
	CreatedAt    time.Time      `json:"created_at"`
	UpdatedAt    time.Time      `json:"updated_at"`
	DeletedAt    gorm.DeletedAt `gorm:"index" json:"-"`
	Name         string         `gorm:"size:100" json:"name"`
	Type         int            `gorm:"default:1" json:"type"`
	Key          string         `gorm:"size:1000" json:"key"`
	BaseURL      string         `gorm:"size:500" json:"base_url"`
	Models       string         `gorm:"type:text" json:"models"` // comma-separated, * = all
	Priority     int            `gorm:"default:0" json:"priority"`
	Weight       int            `gorm:"default:1" json:"weight"`
	Status       int            `gorm:"default:1" json:"status"` // 1=active 0=disabled
	ResponseTime int64          `json:"response_time"`  // ms, last test
	ErrorCount   int            `json:"error_count"`
	TestAt       *time.Time     `json:"test_at"`
	ModelMapping string         `gorm:"type:text" json:"model_mapping"` // JSON {"req_model":"upstream_model"}
}

func (c *Channel) EffectiveBaseURL() string {
	if c.BaseURL != "" {
		return strings.TrimRight(c.BaseURL, "/")
	}
	if url, ok := ChannelDefaultBaseURL[c.Type]; ok {
		return url
	}
	return "https://api.openai.com"
}

func (c *Channel) SupportsModel(model string) bool {
	if c.Models == "" || c.Models == "*" {
		return true
	}
	for _, m := range strings.Split(c.Models, ",") {
		if strings.TrimSpace(m) == model {
			return true
		}
	}
	return false
}
