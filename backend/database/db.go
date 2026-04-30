package database

import (
	"fmt"
	"log"
	"os"
	"path/filepath"
	"strings"

	"github.com/sundh/claw-api/config"
	"github.com/sundh/claw-api/model"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

var DB *gorm.DB

func Init() {
	dir := filepath.Dir(config.DBPath)
	if err := os.MkdirAll(dir, 0755); err != nil {
		log.Fatalf("failed to create db dir: %v", err)
	}

	var err error
	DB, err = gorm.Open(sqlite.Open(config.DBPath), &gorm.Config{
		Logger: logger.Default.LogMode(logger.Silent),
	})
	if err != nil {
		log.Fatalf("failed to open database: %v", err)
	}

	if err := DB.AutoMigrate(
		&model.User{},
		&model.Channel{},
		&model.Token{},
		&model.Log{},
		&model.RedeemCode{},
		&model.Setting{},
		&model.ModelCache{},
	); err != nil {
		log.Fatalf("failed to migrate database: %v", err)
	}

	allowDuplicateChannelKeys()
	createDefaultAdmin()
}

func allowDuplicateChannelKeys() {
	if DB.Dialector.Name() != "sqlite" {
		return
	}

	type indexRow struct {
		Name   string `gorm:"column:name"`
		Unique int    `gorm:"column:unique"`
	}
	var indexes []indexRow
	if err := DB.Raw("PRAGMA index_list('channels')").Scan(&indexes).Error; err != nil {
		log.Printf("failed to inspect channel indexes: %v", err)
		return
	}

	for _, idx := range indexes {
		if idx.Unique == 0 {
			continue
		}

		type indexColumn struct {
			Name string `gorm:"column:name"`
		}
		var columns []indexColumn
		if err := DB.Raw(fmt.Sprintf("PRAGMA index_info('%s')", strings.ReplaceAll(idx.Name, "'", "''"))).Scan(&columns).Error; err != nil {
			log.Printf("failed to inspect channel index %s: %v", idx.Name, err)
			continue
		}

		if len(columns) == 1 && strings.EqualFold(columns[0].Name, "key") {
			if err := DB.Exec("DROP INDEX IF EXISTS " + quoteSQLiteIdent(idx.Name)).Error; err != nil {
				log.Printf("failed to drop unique channel key index %s: %v", idx.Name, err)
			}
		}
	}
}

func quoteSQLiteIdent(name string) string {
	return `"` + strings.ReplaceAll(name, `"`, `""`) + `"`
}

func createDefaultAdmin() {
	var count int64
	DB.Model(&model.User{}).Count(&count)
	if count > 0 {
		return
	}

	hash, _ := bcrypt.GenerateFromPassword([]byte("admin123"), bcrypt.DefaultCost)
	admin := model.User{
		Username:    "admin",
		Password:    string(hash),
		DisplayName: "管理员",
		Role:        model.RoleAdmin,
		Status:      1,
		Quota:       99999999999,
	}
	if err := DB.Create(&admin).Error; err != nil {
		log.Printf("failed to create default admin: %v", err)
	} else {
		log.Println("Default admin created: admin / admin123  ← please change the password")
	}
}
