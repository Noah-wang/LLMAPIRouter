package user

import (
	"crypto/rand"
	"encoding/hex"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/sundh/claw-api/database"
	"github.com/sundh/claw-api/middleware"
	"github.com/sundh/claw-api/model"
	"golang.org/x/crypto/bcrypt"
)

// ─── Profile ──────────────────────────────────────────────────────────────────

func GetProfile(c *gin.Context) {
	uid := middleware.GetUserID(c)
	var user model.User
	if err := database.DB.First(&user, uid).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "用户不存在"})
		return
	}
	c.JSON(http.StatusOK, user)
}

func UpdateProfile(c *gin.Context) {
	uid := middleware.GetUserID(c)
	var req struct {
		DisplayName string `json:"display_name"`
		Email       string `json:"email"`
		Password    string `json:"password"`
		OldPassword string `json:"old_password"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "参数错误"})
		return
	}

	var user model.User
	database.DB.First(&user, uid)

	updates := map[string]interface{}{}
	if req.DisplayName != "" {
		updates["display_name"] = req.DisplayName
	}
	if req.Email != "" {
		updates["email"] = req.Email
	}
	if req.Password != "" {
		if req.OldPassword == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "修改密码需要提供原密码"})
			return
		}
		if err := bcrypt.CompareHashAndPassword([]byte(user.Password), []byte(req.OldPassword)); err != nil {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "原密码不正确"})
			return
		}
		hash, _ := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
		updates["password"] = string(hash)
	}

	database.DB.Model(&user).Updates(updates)
	database.DB.First(&user, uid)
	c.JSON(http.StatusOK, user)
}

// ─── Tokens (user's own API keys) ─────────────────────────────────────────────

func ListMyTokens(c *gin.Context) {
	uid := middleware.GetUserID(c)
	var tokens []model.Token
	database.DB.Where("user_id = ?", uid).Order("id DESC").Find(&tokens)
	c.JSON(http.StatusOK, gin.H{"data": tokens, "total": len(tokens)})
}

func CreateMyToken(c *gin.Context) {
	uid := middleware.GetUserID(c)
	var req struct {
		Name      string     `json:"name"`
		ExpiredAt *time.Time `json:"expired_at"`
		Models    string     `json:"models"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "参数错误"})
		return
	}
	if req.Name == "" {
		req.Name = "我的密钥"
	}

	key := "sk-claw-" + randomHex(24)
	tok := model.Token{
		UserID:    uid,
		Name:      req.Name,
		Key:       key,
		Quota:     -1, // inherit from user
		ExpiredAt: req.ExpiredAt,
		Models:    req.Models,
		Status:    1,
	}
	if err := database.DB.Create(&tok).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "创建失败"})
		return
	}
	c.JSON(http.StatusOK, tok)
}

func UpdateMyToken(c *gin.Context) {
	uid := middleware.GetUserID(c)
	id, _ := strconv.Atoi(c.Param("id"))

	var tok model.Token
	if err := database.DB.Where("id = ? AND user_id = ?", id, uid).First(&tok).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "密钥不存在"})
		return
	}

	var req struct {
		Name   string `json:"name"`
		Status int    `json:"status"`
	}
	c.ShouldBindJSON(&req)
	if req.Name != "" {
		tok.Name = req.Name
	}
	if req.Status != 0 {
		tok.Status = req.Status
	}
	database.DB.Save(&tok)
	c.JSON(http.StatusOK, tok)
}

func DeleteMyToken(c *gin.Context) {
	uid := middleware.GetUserID(c)
	id, _ := strconv.Atoi(c.Param("id"))
	result := database.DB.Where("id = ? AND user_id = ?", id, uid).Delete(&model.Token{})
	if result.RowsAffected == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "密钥不存在"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "已删除"})
}

// ─── Usage ────────────────────────────────────────────────────────────────────

func GetMyUsage(c *gin.Context) {
	uid := middleware.GetUserID(c)
	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	pageSize, _ := strconv.Atoi(c.DefaultQuery("page_size", "20"))
	offset := (page - 1) * pageSize

	var logs []model.Log
	var total int64
	database.DB.Model(&model.Log{}).Where("user_id = ?", uid).Count(&total)
	database.DB.Where("user_id = ?", uid).
		Order("created_at DESC").Offset(offset).Limit(pageSize).Find(&logs)

	// Last 7 days chart
	var chartData []gin.H
	for i := 6; i >= 0; i-- {
		day := time.Now().AddDate(0, 0, -i).Truncate(24 * time.Hour)
		nextDay := day.Add(24 * time.Hour)
		var cost struct{ Total int64 }
		database.DB.Model(&model.Log{}).Select("SUM(quota) as total").
			Where("user_id = ? AND created_at >= ? AND created_at < ?", uid, day, nextDay).Scan(&cost)
		chartData = append(chartData, gin.H{
			"date": day.Format("01-02"),
			"cost": cost.Total,
		})
	}

	c.JSON(http.StatusOK, gin.H{
		"data":       logs,
		"total":      total,
		"chart_data": chartData,
	})
}

// ─── Device binding ───────────────────────────────────────────────────────────

func BindDevice(c *gin.Context) {
	uid := middleware.GetUserID(c)
	var req struct {
		DeviceID string `json:"device_id" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "请输入设备 ID"})
		return
	}

	// Check if device is already bound to another user
	var existing model.User
	if err := database.DB.Where("device_id = ? AND id != ?", req.DeviceID, uid).First(&existing).Error; err == nil {
		c.JSON(http.StatusConflict, gin.H{"error": "该设备已被其他账号绑定"})
		return
	}

	if err := database.DB.Model(&model.User{}).Where("id = ?", uid).Update("device_id", req.DeviceID).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "绑定失败"})
		return
	}

	var user model.User
	database.DB.First(&user, uid)
	c.JSON(http.StatusOK, gin.H{"message": "绑定成功", "device_id": user.DeviceID})
}

func UnbindDevice(c *gin.Context) {
	uid := middleware.GetUserID(c)
	if err := database.DB.Model(&model.User{}).Where("id = ?", uid).Update("device_id", nil).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "解绑失败"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "已解绑"})
}

// ─── Device auth (no login required, device ID is the credential) ─────────────

func DeviceAuth(c *gin.Context) {
	var req struct {
		DeviceID string `json:"device_id" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "请提供 device_id"})
		return
	}

	// Find user bound to this device
	var user model.User
	if err := database.DB.Where("device_id = ? AND status = 1", req.DeviceID).First(&user).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "设备未绑定或账号已禁用"})
		return
	}

	// Return active tokens
	var tokens []model.Token
	database.DB.Where("user_id = ? AND status = 1", user.ID).
		Select("id, name, key, quota, used_quota, expired_at, models").
		Order("id DESC").Find(&tokens)

	// Filter out expired tokens
	now := time.Now()
	var active []model.Token
	for _, t := range tokens {
		if t.ExpiredAt == nil || t.ExpiredAt.After(now) {
			active = append(active, t)
		}
	}

	quotaRemaining := user.Quota - user.UsedQuota

	c.JSON(http.StatusOK, gin.H{
		"user": gin.H{
			"id":              user.ID,
			"username":        user.Username,
			"display_name":    user.DisplayName,
			"quota_remaining": quotaRemaining,
			"quota_usd":       float64(quotaRemaining) / 1_000_000,
		},
		"tokens": active,
		"count":  len(active),
	})
}

// ─── Redeem ───────────────────────────────────────────────────────────────────

func Redeem(c *gin.Context) {
	uid := middleware.GetUserID(c)
	var req struct {
		Code string `json:"code" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "请输入兑换码"})
		return
	}

	var code model.RedeemCode
	if err := database.DB.Where("code = ? AND status = 1", req.Code).First(&code).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "兑换码无效或已使用"})
		return
	}

	now := time.Now()
	database.DB.Model(&code).Updates(map[string]interface{}{
		"status":      0,
		"redeemed_by": uid,
		"redeemed_at": now,
	})
	database.DB.Exec("UPDATE users SET quota = quota + ? WHERE id = ?", code.Quota, uid)

	c.JSON(http.StatusOK, gin.H{
		"message": "兑换成功",
		"quota":   code.Quota,
	})
}

// ─── Models ───────────────────────────────────────────────────────────────────

// ListModels returns only models from active channels.
// Registry metadata is used where available; otherwise basic info is inferred.
func ListModels(c *gin.Context) {
	var channels []model.Channel
	database.DB.Where("status = 1").Find(&channels)

	seen := map[string]bool{}
	var result []model.ModelInfo

	for _, ch := range channels {
		var ids []string
		if ch.Models == "*" || ch.Models == "" {
			// Wildcard channel: expose all registry models
			for _, m := range model.ModelRegistry {
				if !seen[m.ID] {
					seen[m.ID] = true
					entry := m
					entry.Available = true
					result = append(result, entry)
				}
			}
			continue
		}
		ids = splitModels(ch.Models)
		for _, id := range ids {
			if id == "" || seen[id] {
				continue
			}
			seen[id] = true
			if info, ok := model.ModelRegistryMap[id]; ok {
				// Exact match in registry
				entry := *info
				entry.Available = true
				result = append(result, entry)
			} else if info, ok := model.ModelRegistryMap[modelDisplayName(id)]; ok {
				// Prefix-stripped match: "openai/gpt-4o" → look up "gpt-4o"
				entry := *info
				entry.ID = id // keep original channel ID for routing
				entry.Available = true
				result = append(result, entry)
			} else {
				// Fourth level: check model_cache populated by SyncAllModels
				var cached model.ModelCache
				if err := database.DB.Where("model_id = ?", id).First(&cached).Error; err == nil && cached.ContextWindow > 0 {
					result = append(result, model.ModelInfo{
						ID:            id,
						Name:          cached.Name,
						Provider:      inferProvider(id),
						Description:   cached.Description,
						ContextWindow: cached.ContextWindow,
						InputPrice:    cached.InputPrice,
						OutputPrice:   cached.OutputPrice,
						Available:     true,
					})
				} else {
					result = append(result, model.ModelInfo{
						ID:        id,
						Name:      modelDisplayName(id),
						Provider:  inferProvider(id),
						Available: true,
					})
				}
			}
		}
	}

	c.JSON(http.StatusOK, gin.H{"data": result})
}

// inferProvider guesses a display provider name from an OpenRouter-style "prefix/model" ID.
func inferProvider(id string) string {
	parts := strings.SplitN(id, "/", 2)
	if len(parts) < 2 {
		return "其他"
	}
	switch strings.ToLower(strings.TrimPrefix(parts[0], "~")) {
	case "openai":
		return "OpenAI"
	case "anthropic":
		return "Anthropic"
	case "google":
		return "Google"
	case "deepseek":
		return "DeepSeek"
	case "qwen", "alibaba", "aliyun":
		return "阿里云"
	case "bytedance", "doubao":
		return "字节跳动"
	case "zhipu":
		return "智谱 AI"
	case "meta-llama", "meta":
		return "Meta"
	case "mistralai", "mistral":
		return "Mistral"
	case "cohere":
		return "Cohere"
	case "moonshotai":
		return "月之暗面"
	default:
		return parts[0]
	}
}

// modelDisplayName strips the provider prefix from slash-formatted IDs.
// "openai/gpt-4o" → "gpt-4o", "meta-llama/llama-3-70b" → "llama-3-70b"
func modelDisplayName(id string) string {
	clean := strings.TrimPrefix(id, "~")
	if idx := strings.Index(clean, "/"); idx >= 0 {
		return clean[idx+1:]
	}
	return id
}

func splitModels(s string) []string {
	var result []string
	for _, m := range splitBy(s, ',') {
		if m != "" {
			result = append(result, m)
		}
	}
	return result
}

func splitBy(s string, sep rune) []string {
	var result []string
	start := 0
	for i, r := range s {
		if r == sep {
			result = append(result, s[start:i])
			start = i + 1
		}
	}
	result = append(result, s[start:])
	return result
}

func randomHex(n int) string {
	b := make([]byte, n)
	rand.Read(b)
	return hex.EncodeToString(b)
}
