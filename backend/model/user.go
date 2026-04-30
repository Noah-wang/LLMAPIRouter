package model

import (
	"time"

	"gorm.io/gorm"
)

const (
	RoleUser  = 1
	RoleAdmin = 10
)

type User struct {
	ID          uint           `gorm:"primarykey" json:"id"`
	CreatedAt   time.Time      `json:"created_at"`
	UpdatedAt   time.Time      `json:"updated_at"`
	DeletedAt   gorm.DeletedAt `gorm:"index" json:"-"`
	Username    string         `gorm:"uniqueIndex;size:50" json:"username"`
	Password    string         `gorm:"size:200" json:"-"`
	Email       string         `gorm:"size:200" json:"email"`
	DisplayName string         `gorm:"size:100" json:"display_name"`
	Role        int            `gorm:"default:1" json:"role"`
	Status      int            `gorm:"default:1" json:"status"` // 1=active 0=disabled
	Quota       int64          `gorm:"default:0" json:"quota"`
	UsedQuota   int64          `gorm:"default:0" json:"used_quota"`
	DeviceID    string         `gorm:"size:100;index;default:null" json:"device_id"` // OpenClaw hardware ID
}
