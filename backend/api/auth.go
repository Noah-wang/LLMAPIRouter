package api

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/sundh/claw-api/api/admin"
	"github.com/sundh/claw-api/database"
	"github.com/sundh/claw-api/middleware"
	"github.com/sundh/claw-api/model"
	"golang.org/x/crypto/bcrypt"
)

func Login(c *gin.Context) {
	var req struct {
		Username string `json:"username" binding:"required"`
		Password string `json:"password" binding:"required"`
		Scope    string `json:"scope"` // "admin" or "" (user)
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "请填写用户名和密码"})
		return
	}

	var user model.User
	if err := database.DB.Where("username = ?", req.Username).First(&user).Error; err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "用户名或密码错误"})
		return
	}
	if user.Status == 0 {
		c.JSON(http.StatusForbidden, gin.H{"error": "账号已被禁用"})
		return
	}
	if err := bcrypt.CompareHashAndPassword([]byte(user.Password), []byte(req.Password)); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "用户名或密码错误"})
		return
	}
	if req.Scope == "admin" && user.Role < model.RoleAdmin {
		c.JSON(http.StatusForbidden, gin.H{"error": "无管理员权限"})
		return
	}
	if req.Scope == "user" && user.Role >= model.RoleAdmin {
		c.JSON(http.StatusForbidden, gin.H{"error": "请前往管理员页面登录"})
		return
	}

	token, err := middleware.GenerateJWT(user.ID, user.Role)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "生成 Token 失败"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"token": token,
		"user": gin.H{
			"id":           user.ID,
			"username":     user.Username,
			"display_name": user.DisplayName,
			"email":        user.Email,
			"role":         user.Role,
			"quota":        user.Quota,
			"used_quota":   user.UsedQuota,
			"device_id":    user.DeviceID,
		},
	})
}

func Register(c *gin.Context) {
	if admin.GetSettingValue("allow_register") == "false" {
		c.JSON(http.StatusForbidden, gin.H{"error": "当前不开放注册"})
		return
	}

	var req struct {
		Username string `json:"username" binding:"required,min=3,max=50"`
		Password string `json:"password" binding:"required,min=6"`
		Email    string `json:"email"`
		DeviceID string `json:"device_id"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "用户名至少3位，密码至少6位"})
		return
	}
	req.DeviceID = strings.TrimSpace(req.DeviceID)

	var existing model.User
	if database.DB.Where("username = ?", req.Username).First(&existing).Error == nil {
		c.JSON(http.StatusConflict, gin.H{"error": "用户名已存在"})
		return
	}
	if req.DeviceID != "" {
		if database.DB.Where("device_id = ?", req.DeviceID).First(&existing).Error == nil {
			c.JSON(http.StatusConflict, gin.H{"error": "该机器码已被其他账号绑定"})
			return
		}
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "密码处理失败"})
		return
	}

	defaultQuota, _ := strconv.ParseInt(admin.GetSettingValue("default_user_quota"), 10, 64)
	if defaultQuota == 0 {
		defaultQuota = 1000000
	}
	user := model.User{
		Username:    req.Username,
		Password:    string(hash),
		Email:       req.Email,
		DisplayName: req.Username,
		Role:        model.RoleUser,
		Status:      1,
		Quota:       defaultQuota,
		DeviceID:    req.DeviceID,
	}
	if err := database.DB.Create(&user).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "注册失败"})
		return
	}

	token, _ := middleware.GenerateJWT(user.ID, user.Role)
	c.JSON(http.StatusOK, gin.H{
		"token": token,
		"user": gin.H{
			"id":           user.ID,
			"username":     user.Username,
			"display_name": user.DisplayName,
			"email":        user.Email,
			"role":         user.Role,
			"quota":        user.Quota,
			"used_quota":   user.UsedQuota,
			"device_id":    user.DeviceID,
		},
	})
}

func PublicSettings(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{
		"allow_register": admin.GetSettingValue("allow_register") != "false",
		"site_name":      admin.GetSettingValue("site_name"),
	})
}
