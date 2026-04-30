package model

import (
	"time"

	"gorm.io/gorm"
)

type RedeemCode struct {
	ID         uint           `gorm:"primarykey" json:"id"`
	CreatedAt  time.Time      `json:"created_at"`
	UpdatedAt  time.Time      `json:"updated_at"`
	DeletedAt  gorm.DeletedAt `gorm:"index" json:"-"`
	Code       string         `gorm:"uniqueIndex;size:100" json:"code"`
	Quota      int64          `json:"quota"`
	Status     int            `gorm:"default:1" json:"status"` // 1=available 0=used/disabled
	CreatedBy  uint           `json:"created_by"`
	RedeemedBy uint           `json:"redeemed_by"`
	RedeemedAt *time.Time     `json:"redeemed_at"`
}
