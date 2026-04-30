package model

import (
	"time"

	"gorm.io/gorm"
)

type Token struct {
	ID        uint           `gorm:"primarykey" json:"id"`
	CreatedAt time.Time      `json:"created_at"`
	UpdatedAt time.Time      `json:"updated_at"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
	UserID    uint           `gorm:"index" json:"user_id"`
	Name      string         `gorm:"size:100" json:"name"`
	Key       string         `gorm:"uniqueIndex;size:100" json:"key"`
	Status    int            `gorm:"default:1" json:"status"` // 1=active 0=disabled
	Quota     int64          `gorm:"default:-1" json:"quota"` // -1 = unlimited
	UsedQuota int64          `gorm:"default:0" json:"used_quota"`
	ExpiredAt *time.Time     `json:"expired_at"`
	Models    string         `gorm:"type:text" json:"models"` // empty = all models
	IPLimit   string         `gorm:"type:text" json:"ip_limit"`
	User      *User          `gorm:"foreignKey:UserID" json:"user,omitempty"`
}
