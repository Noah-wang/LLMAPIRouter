package model

import "gorm.io/gorm"

// ModelCache stores pricing and context metadata fetched from upstream providers
// (e.g. OpenRouter /api/v1/models) during SyncAllModels.
type ModelCache struct {
	gorm.Model
	ModelID       string  `gorm:"uniqueIndex;size:200"`
	Name          string  `gorm:"size:200"`
	Description   string  `gorm:"size:1000"`
	ContextWindow int
	InputPrice    float64 // USD per 1M tokens
	OutputPrice   float64 // USD per 1M tokens
}
