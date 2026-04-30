package model

import "time"

type Log struct {
	ID               uint      `gorm:"primarykey" json:"id"`
	CreatedAt        time.Time `gorm:"index" json:"created_at"`
	UserID           uint      `gorm:"index" json:"user_id"`
	TokenID          uint      `gorm:"index" json:"token_id"`
	ChannelID        uint      `gorm:"index" json:"channel_id"`
	TokenName        string    `gorm:"size:100" json:"token_name"`
	ModelName        string    `gorm:"size:100" json:"model_name"`
	PromptTokens     int       `json:"prompt_tokens"`
	CompletionTokens int       `json:"completion_tokens"`
	TotalTokens      int       `json:"total_tokens"`
	Quota            int64     `json:"quota"` // cost in quota units
	IsStream         bool      `json:"is_stream"`
	Duration         int64     `json:"duration"` // ms
	StatusCode       int       `json:"status_code"`
	IP               string    `gorm:"size:50" json:"ip"`
	ChannelName      string    `gorm:"size:100" json:"channel_name"`
	Username         string    `gorm:"size:100" json:"username"`
}
