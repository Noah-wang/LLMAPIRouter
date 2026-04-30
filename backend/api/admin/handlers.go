package admin

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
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

// ─── Dashboard ────────────────────────────────────────────────────────────────

func Dashboard(c *gin.Context) {
	var userCount, channelCount, tokenCount int64
	database.DB.Model(&model.User{}).Count(&userCount)
	database.DB.Model(&model.Channel{}).Count(&channelCount)
	database.DB.Model(&model.Token{}).Count(&tokenCount)

	var totalQuota, totalUsed struct{ Total int64 }
	database.DB.Model(&model.User{}).Select("SUM(quota) as total").Scan(&totalQuota)
	database.DB.Model(&model.User{}).Select("SUM(used_quota) as total").Scan(&totalUsed)

	var todayLogs int64
	today := time.Now().Truncate(24 * time.Hour)
	database.DB.Model(&model.Log{}).Where("created_at >= ?", today).Count(&todayLogs)

	var todayCost struct{ Total int64 }
	database.DB.Model(&model.Log{}).Select("SUM(quota) as total").Where("created_at >= ?", today).Scan(&todayCost)

	// Last 7 days request chart data
	var chartData []gin.H
	for i := 6; i >= 0; i-- {
		day := time.Now().AddDate(0, 0, -i).Truncate(24 * time.Hour)
		nextDay := day.Add(24 * time.Hour)
		var count int64
		database.DB.Model(&model.Log{}).Where("created_at >= ? AND created_at < ?", day, nextDay).Count(&count)
		chartData = append(chartData, gin.H{
			"date":  day.Format("01-02"),
			"count": count,
		})
	}

	c.JSON(http.StatusOK, gin.H{
		"user_count":     userCount,
		"channel_count":  channelCount,
		"token_count":    tokenCount,
		"total_quota":    totalQuota.Total,
		"total_used":     totalUsed.Total,
		"today_requests": todayLogs,
		"today_cost":     todayCost.Total,
		"chart_data":     chartData,
	})
}

// ─── Channels ─────────────────────────────────────────────────────────────────

func ListChannels(c *gin.Context) {
	var channels []model.Channel
	database.DB.Order("priority DESC, id ASC").Find(&channels)
	c.JSON(http.StatusOK, gin.H{"data": channels, "total": len(channels)})
}

func CreateChannel(c *gin.Context) {
	var ch model.Channel
	if err := c.ShouldBindJSON(&ch); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "参数错误: " + err.Error()})
		return
	}
	ch.ID = 0
	if err := database.DB.Create(&ch).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "创建失败: " + err.Error()})
		return
	}
	c.JSON(http.StatusOK, ch)
}

func UpdateChannel(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("id"))
	var ch model.Channel
	if err := database.DB.First(&ch, id).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "渠道不存在"})
		return
	}
	if err := c.ShouldBindJSON(&ch); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "参数错误"})
		return
	}
	ch.ID = uint(id)
	if err := database.DB.Save(&ch).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "更新失败: " + err.Error()})
		return
	}
	c.JSON(http.StatusOK, ch)
}

func DeleteChannel(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("id"))
	database.DB.Delete(&model.Channel{}, id)
	c.JSON(http.StatusOK, gin.H{"message": "已删除"})
}

func TestChannel(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("id"))
	var ch model.Channel
	if err := database.DB.First(&ch, id).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "渠道不存在"})
		return
	}

	start := time.Now()
	var statusCode int
	var errMsg string

	if isCustomBaseURL(&ch) {
		statusCode, errMsg = testOpenAI(&ch)
	} else {
		switch ch.Type {
		case model.ChannelTypeClaude:
			statusCode, errMsg = testClaude(&ch)
		case model.ChannelTypeGemini:
			statusCode, errMsg = testGemini(&ch)
		default:
			statusCode, errMsg = testOpenAI(&ch)
		}
	}

	elapsed := time.Since(start).Milliseconds()
	now := time.Now()

	if statusCode == 200 {
		database.DB.Model(&ch).Updates(map[string]interface{}{
			"response_time": elapsed,
			"test_at":       now,
			"error_count":   0,
		})
		c.JSON(http.StatusOK, gin.H{"success": true, "response_time": elapsed})
	} else {
		database.DB.Model(&ch).UpdateColumn("error_count", ch.ErrorCount+1)
		c.JSON(http.StatusOK, gin.H{"success": false, "error": errMsg, "status_code": statusCode})
	}
}

func v1URL(ch *model.Channel, path string) string {
	base := strings.TrimRight(ch.EffectiveBaseURL(), "/")
	
	// Check if base ends with /v + digit (e.g., /v1, /v3, /v4)
	hasVersionSuffix := false
	if len(base) > 2 && base[len(base)-2] == 'v' && base[len(base)-1] >= '0' && base[len(base)-1] <= '9' {
		if len(base) == 2 || base[len(base)-3] == '/' {
			hasVersionSuffix = true
		}
	}
	
	if !hasVersionSuffix && !strings.HasSuffix(base, "/v1") {
		base += "/v1"
	}
	return base + path
}

func testOpenAI(ch *model.Channel) (int, string) {
	req, _ := http.NewRequest("GET", v1URL(ch, "/models"), nil)
	req.Header.Set("Authorization", "Bearer "+ch.Key)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return 0, err.Error()
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		body, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, string(body)
	}
	return resp.StatusCode, ""
}

func testClaude(ch *model.Channel) (int, string) {
	req, _ := http.NewRequest("GET", v1URL(ch, "/models"), nil)
	req.Header.Set("x-api-key", ch.Key)
	req.Header.Set("anthropic-version", "2023-06-01")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return 0, err.Error()
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		body, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, string(body)
	}
	return resp.StatusCode, ""
}

func testGemini(ch *model.Channel) (int, string) {
	url := fmt.Sprintf("%s/v1beta/models?key=%s", ch.EffectiveBaseURL(), ch.Key)
	resp, err := http.DefaultClient.Get(url)
	if err != nil {
		return 0, err.Error()
	}
	defer resp.Body.Close()
	return resp.StatusCode, ""
}

// SyncAllModels loops through all active channels, fetches their model lists,
// and writes them back to the database. Returns per-channel results.
// For OpenAI-compatible channels (custom base URL), also caches pricing metadata.
func SyncAllModels(c *gin.Context) {
	var channels []model.Channel
	database.DB.Where("status = 1").Find(&channels)

	type result struct {
		ID      uint     `json:"id"`
		Name    string   `json:"name"`
		Models  []string `json:"models"`
		Count   int      `json:"count"`
		Error   string   `json:"error,omitempty"`
		Success bool     `json:"success"`
	}
	var results []result

	for _, ch := range channels {
		var models []string
		var fetchErr error

		if isCustomBaseURL(&ch) {
			models, fetchErr = fetchOpenAIModels(&ch)
			if fetchErr == nil {
				// Best-effort: cache rich metadata from OpenRouter-style /models endpoint
				cacheOpenAIModelMetadata(&ch)
			}
		} else {
			switch ch.Type {
			case model.ChannelTypeClaude:
				models, fetchErr = fetchClaudeModels(&ch)
			case model.ChannelTypeGemini:
				models, fetchErr = fetchGeminiModels(&ch)
			default:
				models, fetchErr = fetchOpenAIModels(&ch)
			}
		}

		r := result{ID: ch.ID, Name: ch.Name}
		if fetchErr != nil {
			r.Error = fetchErr.Error()
		} else if len(models) > 0 {
			joined := strings.Join(models, ",")
			database.DB.Model(&ch).Update("models", joined)
			r.Models = models
			r.Count = len(models)
			r.Success = true
		} else {
			r.Error = "返回模型列表为空"
		}
		results = append(results, r)
	}

	c.JSON(http.StatusOK, gin.H{"results": results, "total_channels": len(channels)})
}

// cacheOpenAIModelMetadata fetches rich model metadata from an OpenAI-compatible
// /models endpoint and upserts it into the model_cache table.
// OpenRouter returns context_length and pricing fields; other providers may not.
func cacheOpenAIModelMetadata(ch *model.Channel) {
	url := v1URL(ch, "/models")
	req, _ := http.NewRequest("GET", url, nil)
	req.Header.Set("Authorization", "Bearer "+ch.Key)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return
	}

	var body struct {
		Data []struct {
			ID            string `json:"id"`
			Name          string `json:"name"`
			Description   string `json:"description"`
			ContextLength int    `json:"context_length"`
			Pricing       struct {
				Prompt     string `json:"prompt"`
				Completion string `json:"completion"`
			} `json:"pricing"`
		} `json:"data"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
		return
	}

	for _, m := range body.Data {
		if m.ContextLength == 0 {
			continue // no useful metadata
		}
		inputPrice, _ := strconv.ParseFloat(m.Pricing.Prompt, 64)
		outputPrice, _ := strconv.ParseFloat(m.Pricing.Completion, 64)

		cache := model.ModelCache{
			ModelID:       m.ID,
			Name:          m.Name,
			Description:   m.Description,
			ContextWindow: m.ContextLength,
			InputPrice:    inputPrice * 1_000_000,
			OutputPrice:   outputPrice * 1_000_000,
		}
		// Upsert: update on conflict
		database.DB.Where(model.ModelCache{ModelID: m.ID}).
			Assign(model.ModelCache{
				Name:          cache.Name,
				Description:   cache.Description,
				ContextWindow: cache.ContextWindow,
				InputPrice:    cache.InputPrice,
				OutputPrice:   cache.OutputPrice,
			}).FirstOrCreate(&cache)
	}
}

// FetchModels calls the upstream provider to get its model list.
// Optional prefix_filter (e.g. "openai/") limits results to that provider prefix.
func FetchModels(c *gin.Context) {
	var req struct {
		Type         int    `json:"type"`
		Key          string `json:"key" binding:"required"`
		BaseURL      string `json:"base_url"`
		PrefixFilter string `json:"prefix_filter"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "需要提供 type、key"})
		return
	}

	ch := &model.Channel{Type: req.Type, Key: req.Key, BaseURL: req.BaseURL}

	var models []string
	var fetchErr error

	// If a custom base URL is provided that differs from the provider default,
	// treat as OpenAI-compatible (e.g. OpenRouter uses Bearer auth for all types).
	defaultURL := model.ChannelDefaultBaseURL[req.Type]
	isCustomBase := req.BaseURL != "" && !strings.HasPrefix(strings.TrimRight(req.BaseURL, "/"), strings.TrimRight(defaultURL, "/"))

	if isCustomBase {
		models, fetchErr = fetchOpenAIModels(ch)
	} else {
		switch req.Type {
		case model.ChannelTypeClaude:
			models, fetchErr = fetchClaudeModels(ch)
		case model.ChannelTypeGemini:
			models, fetchErr = fetchGeminiModels(ch)
		default:
			models, fetchErr = fetchOpenAIModels(ch)
		}
	}

	if fetchErr != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": fetchErr.Error()})
		return
	}

	// Group by provider prefix for the UI to display
	providerCount := map[string]int{}
	for _, m := range models {
		prefix := providerPrefix(m)
		providerCount[prefix]++
	}

	// Apply prefix filter if specified
	if req.PrefixFilter != "" {
		var filtered []string
		for _, m := range models {
			if strings.HasPrefix(m, req.PrefixFilter) {
				filtered = append(filtered, m)
			}
		}
		models = filtered
	}

	c.JSON(http.StatusOK, gin.H{
		"models":         models,
		"total":          len(models),
		"provider_count": providerCount,
	})
}

// isCustomBaseURL returns true when the channel has a base URL that differs
// from its provider default — indicating a proxy/relay like OpenRouter.
// In that case we always use OpenAI-compatible (Bearer) auth for fetching.
func isCustomBaseURL(ch *model.Channel) bool {
	if ch.BaseURL == "" {
		return false
	}
	defaultURL := model.ChannelDefaultBaseURL[ch.Type]
	return !strings.HasPrefix(strings.TrimRight(ch.BaseURL, "/"), strings.TrimRight(defaultURL, "/"))
}

func providerPrefix(modelID string) string {
	if idx := strings.Index(modelID, "/"); idx > 0 {
		return strings.TrimPrefix(modelID[:idx], "~")
	}
	return "other"
}

func fetchOpenAIModels(ch *model.Channel) ([]string, error) {
	url := v1URL(ch, "/models")
	req, _ := http.NewRequest("GET", url, nil)
	req.Header.Set("Authorization", "Bearer "+ch.Key)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != 200 {
		bodyBytes, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("HTTP %d: %s", resp.StatusCode, string(bodyBytes))
	}

	var body struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
		return nil, fmt.Errorf("解析响应失败: %v", err)
	}
	var ids []string
	for _, m := range body.Data {
		ids = append(ids, m.ID)
	}
	return ids, nil
}

func fetchClaudeModels(ch *model.Channel) ([]string, error) {
	url := v1URL(ch, "/models")
	req, _ := http.NewRequest("GET", url, nil)
	req.Header.Set("x-api-key", ch.Key)
	req.Header.Set("anthropic-version", "2023-06-01")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != 200 {
		bodyBytes, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("HTTP %d: %s", resp.StatusCode, string(bodyBytes))
	}

	var body struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
		return nil, fmt.Errorf("解析响应失败: %v", err)
	}
	var ids []string
	for _, m := range body.Data {
		ids = append(ids, m.ID)
	}
	return ids, nil
}

func fetchGeminiModels(ch *model.Channel) ([]string, error) {
	url := fmt.Sprintf("%s/v1beta/models?key=%s&pageSize=100", ch.EffectiveBaseURL(), ch.Key)
	resp, err := http.DefaultClient.Get(url)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != 200 {
		bodyBytes, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("HTTP %d: %s", resp.StatusCode, string(bodyBytes))
	}

	var body struct {
		Models []struct {
			Name string `json:"name"` // e.g. "models/gemini-pro"
		} `json:"models"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
		return nil, fmt.Errorf("解析响应失败: %v", err)
	}
	var ids []string
	for _, m := range body.Models {
		// strip "models/" prefix so it matches standard usage
		id := strings.TrimPrefix(m.Name, "models/")
		// only include generative models
		if strings.Contains(id, "gemini") || strings.Contains(id, "text-") {
			ids = append(ids, id)
		}
	}
	return ids, nil
}

// ─── Tokens (API Keys) ────────────────────────────────────────────────────────

func ListTokens(c *gin.Context) {
	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	pageSize, _ := strconv.Atoi(c.DefaultQuery("page_size", "20"))
	if pageSize > 100 {
		pageSize = 100
	}
	offset := (page - 1) * pageSize

	var tokens []model.Token
	var total int64
	q := database.DB.Model(&model.Token{}).Preload("User")
	if userID := c.Query("user_id"); userID != "" {
		q = q.Where("user_id = ?", userID)
	}
	q.Count(&total)
	q.Offset(offset).Limit(pageSize).Order("id DESC").Find(&tokens)
	c.JSON(http.StatusOK, gin.H{"data": tokens, "total": total})
}

func CreateToken(c *gin.Context) {
	var req struct {
		UserID    uint       `json:"user_id"`
		Name      string     `json:"name"`
		Quota     int64      `json:"quota"`
		ExpiredAt *time.Time `json:"expired_at"`
		Models    string     `json:"models"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "参数错误"})
		return
	}
	if req.UserID == 0 {
		req.UserID = middleware.GetUserID(c)
	}

	key := "sk-claw-" + randomHex(24)
	tok := model.Token{
		UserID:    req.UserID,
		Name:      req.Name,
		Key:       key,
		Quota:     req.Quota,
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

func UpdateToken(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("id"))
	var tok model.Token
	if err := database.DB.First(&tok, id).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "不存在"})
		return
	}
	if err := c.ShouldBindJSON(&tok); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "参数错误"})
		return
	}
	tok.ID = uint(id)
	database.DB.Save(&tok)
	c.JSON(http.StatusOK, tok)
}

func DeleteToken(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("id"))
	database.DB.Delete(&model.Token{}, id)
	c.JSON(http.StatusOK, gin.H{"message": "已删除"})
}

// ─── Users ────────────────────────────────────────────────────────────────────

func ListUsers(c *gin.Context) {
	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	pageSize, _ := strconv.Atoi(c.DefaultQuery("page_size", "20"))
	offset := (page - 1) * pageSize

	var users []model.User
	var total int64
	database.DB.Model(&model.User{}).Count(&total)
	database.DB.Offset(offset).Limit(pageSize).Order("id DESC").Find(&users)
	c.JSON(http.StatusOK, gin.H{"data": users, "total": total})
}

func CreateUser(c *gin.Context) {
	var req struct {
		Username string `json:"username" binding:"required"`
		Password string `json:"password" binding:"required"`
		Email    string `json:"email"`
		Role     int    `json:"role"`
		Quota    int64  `json:"quota"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "参数错误"})
		return
	}
	hash, _ := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	user := model.User{
		Username:    req.Username,
		Password:    string(hash),
		Email:       req.Email,
		DisplayName: req.Username,
		Role:        req.Role,
		Status:      1,
		Quota:       req.Quota,
	}
	if user.Role == 0 {
		user.Role = model.RoleUser
	}
	if err := database.DB.Create(&user).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "创建失败"})
		return
	}
	c.JSON(http.StatusOK, user)
}

func UpdateUser(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("id"))
	var user model.User
	if err := database.DB.First(&user, id).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "用户不存在"})
		return
	}
	var req struct {
		DisplayName string `json:"display_name"`
		Email       string `json:"email"`
		Role        int    `json:"role"`
		Status      int    `json:"status"`
		Quota       int64  `json:"quota"`
		Password    string `json:"password"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "参数错误"})
		return
	}
	updates := map[string]interface{}{
		"display_name": req.DisplayName,
		"email":        req.Email,
		"status":       req.Status,
		"quota":        req.Quota,
	}
	if req.Role > 0 {
		updates["role"] = req.Role
	}
	if req.Password != "" {
		hash, _ := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
		updates["password"] = string(hash)
	}
	database.DB.Model(&user).Updates(updates)
	database.DB.First(&user, id)
	c.JSON(http.StatusOK, user)
}

func DeleteUser(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("id"))
	database.DB.Delete(&model.User{}, id)
	c.JSON(http.StatusOK, gin.H{"message": "已删除"})
}

func RechargeUser(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("id"))
	var req struct {
		Quota int64 `json:"quota" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || req.Quota == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "请输入充值额度"})
		return
	}
	result := database.DB.Exec("UPDATE users SET quota = quota + ? WHERE id = ?", req.Quota, id)
	if result.RowsAffected == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "用户不存在"})
		return
	}
	var user model.User
	database.DB.First(&user, id)
	c.JSON(http.StatusOK, gin.H{"message": "充值成功", "quota": user.Quota})
}

// ─── Logs ─────────────────────────────────────────────────────────────────────

func ListLogs(c *gin.Context) {
	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	pageSize, _ := strconv.Atoi(c.DefaultQuery("page_size", "20"))
	offset := (page - 1) * pageSize

	var logs []model.Log
	var total int64
	q := database.DB.Model(&model.Log{})
	if m := c.Query("model"); m != "" {
		q = q.Where("model_name = ?", m)
	}
	if username := c.Query("username"); username != "" {
		q = q.Where("username LIKE ?", "%"+username+"%")
	}
	if startTime := c.Query("start_time"); startTime != "" {
		q = q.Where("created_at >= ?", startTime)
	}
	if endTime := c.Query("end_time"); endTime != "" {
		q = q.Where("created_at <= ?", endTime)
	}
	q.Count(&total)
	q.Offset(offset).Limit(pageSize).Order("created_at DESC").Find(&logs)
	c.JSON(http.StatusOK, gin.H{"data": logs, "total": total})
}

// ─── Redeem Codes ─────────────────────────────────────────────────────────────

func ListRedeemCodes(c *gin.Context) {
	var codes []model.RedeemCode
	database.DB.Order("id DESC").Find(&codes)
	c.JSON(http.StatusOK, gin.H{"data": codes, "total": len(codes)})
}

func GenerateRedeemCodes(c *gin.Context) {
	var req struct {
		Count int   `json:"count" binding:"required,min=1,max=1000"`
		Quota int64 `json:"quota" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "参数错误：需要 count(1-1000) 和 quota"})
		return
	}

	adminID := middleware.GetUserID(c)
	var codes []model.RedeemCode
	for i := 0; i < req.Count; i++ {
		codes = append(codes, model.RedeemCode{
			Code:      randomHex(16),
			Quota:     req.Quota,
			Status:    1,
			CreatedBy: adminID,
		})
	}
	database.DB.Create(&codes)
	c.JSON(http.StatusOK, gin.H{"data": codes, "total": len(codes)})
}

func DeleteRedeemCode(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("id"))
	database.DB.Delete(&model.RedeemCode{}, id)
	c.JSON(http.StatusOK, gin.H{"message": "已删除"})
}

// ─── Settings ─────────────────────────────────────────────────────────────────

var settingDefaults = map[string]string{
	"site_name":          "Claw API",
	"allow_register":     "true",
	"default_user_quota": "1000000",
}

func GetSettingValue(key string) string {
	var s model.Setting
	if database.DB.Where("key = ?", key).First(&s).Error == nil {
		return s.Value
	}
	return settingDefaults[key]
}

func GetSettings(c *gin.Context) {
	result := make(map[string]string)
	for k, v := range settingDefaults {
		result[k] = v
	}
	var rows []model.Setting
	database.DB.Find(&rows)
	for _, row := range rows {
		result[row.Key] = row.Value
	}
	c.JSON(http.StatusOK, result)
}

func UpdateSettings(c *gin.Context) {
	var req map[string]string
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "参数错误"})
		return
	}
	for k, v := range req {
		if _, ok := settingDefaults[k]; !ok {
			continue // only allow known keys
		}
		var s model.Setting
		if database.DB.Where("key = ?", k).First(&s).Error != nil {
			database.DB.Create(&model.Setting{Key: k, Value: v})
		} else {
			database.DB.Model(&s).Update("value", v)
		}
	}
	c.JSON(http.StatusOK, gin.H{"message": "保存成功"})
}

// ─── Batch tokens ─────────────────────────────────────────────────────────────

func BatchCreateTokens(c *gin.Context) {
	var req struct {
		Count     int        `json:"count" binding:"required,min=1,max=500"`
		QuotaUSD  float64    `json:"quota_usd"`  // per-token quota in USD; 0 = unlimited
		ExpiredAt *time.Time `json:"expired_at"` // nil = never
		Models    string     `json:"models"`     // comma-separated; empty = all
		Prefix    string     `json:"prefix"`     // name prefix
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "参数错误: " + err.Error()})
		return
	}

	batchUser := getOrCreateBatchUser()

	prefix := req.Prefix
	if prefix == "" {
		prefix = "批量密钥"
	}

	quota := int64(-1) // unlimited
	if req.QuotaUSD > 0 {
		quota = int64(req.QuotaUSD * 1_000_000)
	}

	var tokens []model.Token
	for i := 0; i < req.Count; i++ {
		key := "sk-claw-" + randomHex(24)
		tok := model.Token{
			UserID:    batchUser.ID,
			Name:      fmt.Sprintf("%s #%d", prefix, i+1),
			Key:       key,
			Quota:     quota,
			ExpiredAt: req.ExpiredAt,
			Models:    req.Models,
			Status:    1,
		}
		if database.DB.Create(&tok).Error == nil {
			tokens = append(tokens, tok)
		}
	}

	c.JSON(http.StatusOK, gin.H{"data": tokens, "total": len(tokens)})
}

func getOrCreateBatchUser() *model.User {
	var user model.User
	if database.DB.Where("username = ?", "_batch_").First(&user).Error == nil {
		return &user
	}
	hash, _ := bcrypt.GenerateFromPassword([]byte(randomHex(16)), bcrypt.DefaultCost)
	user = model.User{
		Username:    "_batch_",
		DisplayName: "批量分发",
		Password:    string(hash),
		Role:        model.RoleUser,
		Quota:       -1,
		Status:      1,
	}
	database.DB.Create(&user)
	return &user
}

// ─── helpers ──────────────────────────────────────────────────────────────────

func randomHex(n int) string {
	b := make([]byte, n)
	rand.Read(b)
	return hex.EncodeToString(b)
}
