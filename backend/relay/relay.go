package relay

import (
	"encoding/json"
	"fmt"
	"io"
	"math/rand"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/sundh/claw-api/database"
	"github.com/sundh/claw-api/model"
)

type RequestMeta struct {
	Model  string `json:"model"`
	Stream bool   `json:"stream"`
}

type Usage struct {
	PromptTokens     int
	CompletionTokens int
}

var httpClient = &http.Client{Timeout: 300 * time.Second}

func RelayHandler(c *gin.Context) {
	startTime := time.Now()

	// Extract API key
	apiKey := strings.TrimPrefix(c.GetHeader("Authorization"), "Bearer ")
	if apiKey == "" || !strings.HasPrefix(apiKey, "sk-claw-") {
		respondError(c, http.StatusUnauthorized, "invalid_request_error", "请提供有效的 API Key")
		return
	}

	// Find token in DB
	var tok model.Token
	if err := database.DB.Where("key = ? AND status = 1", apiKey).First(&tok).Error; err != nil {
		respondError(c, http.StatusUnauthorized, "invalid_request_error", "API Key 无效或已禁用")
		return
	}

	// Read body
	body, err := io.ReadAll(c.Request.Body)
	if err != nil {
		respondError(c, http.StatusBadRequest, "invalid_request_error", "读取请求体失败")
		return
	}

	var meta RequestMeta
	if err := json.Unmarshal(body, &meta); err != nil {
		respondError(c, http.StatusBadRequest, "invalid_request_error", "无效的 JSON 请求")
		return
	}

	if meta.Model == "" {
		respondError(c, http.StatusBadRequest, "invalid_request_error", "请指定 model 字段")
		return
	}

	// Validate token + user quota + IP
	if err := validateToken(&tok, meta.Model, c.ClientIP()); err != nil {
		respondError(c, http.StatusForbidden, "insufficient_quota", err.Error())
		return
	}

	// Select channel with retry-on-error
	tried := map[uint]bool{}
	var ch *model.Channel
	var usage Usage
	var statusCode int

	for {
		ch, err = selectChannel(meta.Model, tried)
		if err != nil {
			respondError(c, http.StatusServiceUnavailable, "service_unavailable", "当前模型无可用渠道: "+meta.Model)
			return
		}

		// Apply model mapping: replace request model name with upstream name if mapped
		upstreamModel := applyModelMapping(ch, meta.Model)
		forwardBody := replaceModelInBody(body, meta.Model, upstreamModel)

		if isCustomBaseURL(ch) {
			usage, statusCode = ForwardOpenAI(c, ch, forwardBody, meta.Stream)
		} else {
			switch ch.Type {
			case model.ChannelTypeClaude:
				usage, statusCode = ForwardClaude(c, ch, forwardBody, meta.Stream)
			case model.ChannelTypeGemini:
				usage, statusCode = ForwardGemini(c, ch, forwardBody, meta.Stream)
			default:
				usage, statusCode = ForwardOpenAI(c, ch, forwardBody, meta.Stream)
			}
		}

		if statusCode >= 500 && !meta.Stream && !c.Writer.Written() {
			// Channel error — increment counter, maybe disable, then retry
			tried[ch.ID] = true
			go func(chID uint, curCount int) {
				newCount := curCount + 1
				updates := map[string]interface{}{"error_count": newCount}
				if newCount >= 5 {
					updates["status"] = 0
				}
				database.DB.Model(&model.Channel{}).Where("id = ?", chID).Updates(updates)
			}(ch.ID, ch.ErrorCount)
			continue
		}
		break
	}

	// Reset error count on success
	if statusCode < 400 && ch.ErrorCount > 0 {
		go database.DB.Model(&model.Channel{}).Where("id = ?", ch.ID).Update("error_count", 0)
	}

	duration := time.Since(startTime).Milliseconds()
	quota := model.CalcQuota(meta.Model, usage.PromptTokens, usage.CompletionTokens)

	go logAndDeduct(&tok, ch, meta.Model, usage, quota, statusCode, duration, c.ClientIP())
}

func ModelsHandler(c *gin.Context) {
	var channels []model.Channel
	database.DB.Where("status = 1").Find(&channels)

	seen := map[string]bool{}
	var models []gin.H
	for _, ch := range channels {
		if ch.Models == "" || ch.Models == "*" {
			continue
		}
		for _, m := range strings.Split(ch.Models, ",") {
			m = strings.TrimSpace(m)
			if m != "" && !seen[m] {
				seen[m] = true
				models = append(models, gin.H{
					"id":      m,
					"object":  "model",
					"created": 1700000000,
					"owned_by": "claw-api",
				})
			}
		}
	}
	if models == nil {
		models = []gin.H{}
	}
	c.JSON(http.StatusOK, gin.H{"object": "list", "data": models})
}

// ─── helpers ──────────────────────────────────────────────────────────────────

func validateToken(tok *model.Token, modelName, clientIP string) error {
	if tok.ExpiredAt != nil && tok.ExpiredAt.Before(time.Now()) {
		return fmt.Errorf("API Key 已过期")
	}
	if tok.Quota >= 0 && tok.UsedQuota >= tok.Quota {
		return fmt.Errorf("API Key 额度已耗尽")
	}

	// Check user global quota
	var user model.User
	if database.DB.First(&user, tok.UserID).Error == nil {
		remaining := user.Quota - user.UsedQuota
		if user.Quota >= 0 && remaining <= 0 {
			return fmt.Errorf("账户额度已耗尽")
		}
	}

	// IP whitelist
	if tok.IPLimit != "" {
		allowed := false
		for _, ip := range strings.Split(tok.IPLimit, ",") {
			if strings.TrimSpace(ip) == clientIP {
				allowed = true
				break
			}
		}
		if !allowed {
			return fmt.Errorf("IP 不在白名单: %s", clientIP)
		}
	}

	// Model allowlist
	if tok.Models != "" {
		allowed := false
		for _, m := range strings.Split(tok.Models, ",") {
			if strings.TrimSpace(m) == modelName {
				allowed = true
				break
			}
		}
		if !allowed {
			return fmt.Errorf("API Key 不允许使用模型: %s", modelName)
		}
	}
	return nil
}

func selectChannel(modelName string, tried map[uint]bool) (*model.Channel, error) {
	var channels []model.Channel
	database.DB.Where("status = 1").Find(&channels)

	var eligible []model.Channel
	for _, ch := range channels {
		if tried[ch.ID] {
			continue
		}
		if ch.SupportsModel(modelName) {
			eligible = append(eligible, ch)
		}
	}
	if len(eligible) == 0 {
		return nil, fmt.Errorf("no channel for model %s", modelName)
	}

	// Find max priority
	maxPri := eligible[0].Priority
	for _, ch := range eligible {
		if ch.Priority > maxPri {
			maxPri = ch.Priority
		}
	}

	// Keep only max-priority channels
	var top []model.Channel
	for _, ch := range eligible {
		if ch.Priority == maxPri {
			top = append(top, ch)
		}
	}

	if len(top) == 1 {
		return &top[0], nil
	}

	// Weighted random
	total := 0
	for _, ch := range top {
		w := ch.Weight
		if w <= 0 {
			w = 1
		}
		total += w
	}
	r := rand.Intn(total)
	cumulative := 0
	for i, ch := range top {
		w := ch.Weight
		if w <= 0 {
			w = 1
		}
		cumulative += w
		if r < cumulative {
			return &top[i], nil
		}
	}
	return &top[0], nil
}

// applyModelMapping returns the upstream model name for a given channel, using its mapping table.
func applyModelMapping(ch *model.Channel, requestModel string) string {
	if ch.ModelMapping == "" {
		return requestModel
	}
	var mapping map[string]string
	if err := json.Unmarshal([]byte(ch.ModelMapping), &mapping); err != nil {
		return requestModel
	}
	if upstream, ok := mapping[requestModel]; ok {
		return upstream
	}
	return requestModel
}

// replaceModelInBody substitutes the model field in the raw JSON body.
func replaceModelInBody(body []byte, from, to string) []byte {
	if from == to {
		return body
	}
	var m map[string]json.RawMessage
	if err := json.Unmarshal(body, &m); err != nil {
		return body
	}
	toJSON, _ := json.Marshal(to)
	m["model"] = toJSON
	out, err := json.Marshal(m)
	if err != nil {
		return body
	}
	return out
}

func logAndDeduct(tok *model.Token, ch *model.Channel, modelName string, usage Usage, quota int64, statusCode int, duration int64, ip string) {
	// Fetch user for display name
	var user model.User
	database.DB.First(&user, tok.UserID)

	logEntry := model.Log{
		UserID:           tok.UserID,
		TokenID:          tok.ID,
		ChannelID:        ch.ID,
		TokenName:        tok.Name,
		ModelName:        modelName,
		PromptTokens:     usage.PromptTokens,
		CompletionTokens: usage.CompletionTokens,
		TotalTokens:      usage.PromptTokens + usage.CompletionTokens,
		Quota:            quota,
		Duration:         duration,
		StatusCode:       statusCode,
		IP:               ip,
		ChannelName:      ch.Name,
		Username:         user.Username,
	}
	database.DB.Create(&logEntry)

	if quota > 0 && statusCode < 400 {
		database.DB.Model(&model.Token{}).Where("id = ?", tok.ID).
			Updates(map[string]interface{}{"used_quota": tok.UsedQuota + quota})
		database.DB.Exec("UPDATE users SET used_quota = used_quota + ? WHERE id = ?", quota, tok.UserID)
	}
}

// isCustomBaseURL returns true when channel has a non-default base URL (e.g. OpenRouter).
// Those services are always OpenAI-compatible regardless of channel type.
func isCustomBaseURL(ch *model.Channel) bool {
	if ch.BaseURL == "" {
		return false
	}
	defaultURL := model.ChannelDefaultBaseURL[ch.Type]
	return !strings.HasPrefix(strings.TrimRight(ch.BaseURL, "/"), strings.TrimRight(defaultURL, "/"))
}

func respondError(c *gin.Context, status int, errType, msg string) {
	c.JSON(status, gin.H{
		"error": gin.H{
			"message": msg,
			"type":    errType,
		},
	})
}
