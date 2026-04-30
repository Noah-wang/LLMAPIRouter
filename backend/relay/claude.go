package relay

import (
	"bufio"
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/sundh/claw-api/model"
)

type claudeRequest struct {
	Model       string          `json:"model"`
	Messages    []claudeMessage `json:"messages"`
	System      string          `json:"system,omitempty"`
	MaxTokens   int             `json:"max_tokens"`
	Stream      bool            `json:"stream"`
	Temperature *float64        `json:"temperature,omitempty"`
	TopP        *float64        `json:"top_p,omitempty"`
}

type claudeMessage struct {
	Role    string        `json:"role"`
	Content []claudeBlock `json:"content"`
}

type claudeBlock struct {
	Type   string `json:"type"`
	Text   string `json:"text,omitempty"`
	Source *struct {
		Type      string `json:"type"`
		MediaType string `json:"media_type"`
		Data      string `json:"data"`
	} `json:"source,omitempty"`
}

type openAIRequest struct {
	Model       string      `json:"model"`
	Messages    []openAIMsg `json:"messages"`
	Stream      bool        `json:"stream"`
	MaxTokens   *int        `json:"max_tokens,omitempty"`
	Temperature *float64    `json:"temperature,omitempty"`
	TopP        *float64    `json:"top_p,omitempty"`
}

type openAIMsg struct {
	Role    string      `json:"role"`
	Content interface{} `json:"content"` // string or []contentPart
}

type contentPart struct {
	Type     string    `json:"type"`
	Text     string    `json:"text,omitempty"`
	ImageURL *imageURL `json:"image_url,omitempty"`
}

type imageURL struct {
	URL string `json:"url"`
}

func ForwardClaude(c *gin.Context, ch *model.Channel, body []byte, stream bool) (Usage, int) {
	var oaiReq openAIRequest
	if err := json.Unmarshal(body, &oaiReq); err != nil {
		respondError(c, http.StatusBadRequest, "invalid_request_error", "无效的请求格式")
		return Usage{}, 400
	}

	claudeReq, err := convertToClaudeRequest(oaiReq, stream)
	if err != nil {
		respondError(c, http.StatusBadRequest, "invalid_request_error", err.Error())
		return Usage{}, 400
	}

	claudeBody, _ := json.Marshal(claudeReq)
	base := strings.TrimRight(ch.EffectiveBaseURL(), "/")
	if !strings.HasSuffix(base, "/v1") {
		base += "/v1"
	}
	upstreamURL := base + "/messages"

	req, err := http.NewRequest("POST", upstreamURL, bytes.NewReader(claudeBody))
	if err != nil {
		respondError(c, http.StatusInternalServerError, "internal_error", "构建请求失败")
		return Usage{}, 500
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-api-key", ch.Key)
	req.Header.Set("anthropic-version", "2023-06-01")

	resp, err := httpClient.Do(req)
	if err != nil {
		respondError(c, http.StatusBadGateway, "upstream_error", "上游请求失败: "+err.Error())
		return Usage{}, 502
	}
	defer resp.Body.Close()

	if !stream {
		return readClaudeNonStream(c, resp, oaiReq.Model)
	}
	return readClaudeStream(c, resp, oaiReq.Model)
}

func convertToClaudeRequest(oai openAIRequest, stream bool) (*claudeRequest, error) {
	cr := &claudeRequest{
		Model:       oai.Model,
		Stream:      stream,
		Temperature: oai.Temperature,
		TopP:        oai.TopP,
		MaxTokens:   4096,
	}
	if oai.MaxTokens != nil {
		cr.MaxTokens = *oai.MaxTokens
	}

	for _, msg := range oai.Messages {
		if msg.Role == "system" {
			cr.System = extractText(msg.Content)
			continue
		}
		cm := claudeMessage{Role: msg.Role}
		cm.Content = extractClaudeContent(msg.Content)
		cr.Messages = append(cr.Messages, cm)
	}
	if len(cr.Messages) == 0 {
		return nil, fmt.Errorf("messages 不能为空")
	}
	return cr, nil
}

func extractText(content interface{}) string {
	switch v := content.(type) {
	case string:
		return v
	case []interface{}:
		var sb strings.Builder
		for _, part := range v {
			if m, ok := part.(map[string]interface{}); ok {
				if t, ok := m["text"].(string); ok {
					sb.WriteString(t)
				}
			}
		}
		return sb.String()
	}
	return ""
}

func extractClaudeContent(content interface{}) []claudeBlock {
	switch v := content.(type) {
	case string:
		return []claudeBlock{{Type: "text", Text: v}}
	case []interface{}:
		var blocks []claudeBlock
		for _, part := range v {
			if m, ok := part.(map[string]interface{}); ok {
				typ, _ := m["type"].(string)
				switch typ {
				case "text":
					text, _ := m["text"].(string)
					blocks = append(blocks, claudeBlock{Type: "text", Text: text})
				case "image_url":
					// Convert base64 image_url to Claude source format
					if iu, ok := m["image_url"].(map[string]interface{}); ok {
						url, _ := iu["url"].(string)
						if strings.HasPrefix(url, "data:") {
							parts := strings.SplitN(url, ",", 2)
							if len(parts) == 2 {
								meta := strings.TrimPrefix(parts[0], "data:")
								mediaType := strings.Split(meta, ";")[0]
								blocks = append(blocks, claudeBlock{Type: "image", Source: &struct {
									Type      string `json:"type"`
									MediaType string `json:"media_type"`
									Data      string `json:"data"`
								}{"base64", mediaType, parts[1]}})
							}
						}
					}
				}
			}
		}
		return blocks
	}
	return []claudeBlock{{Type: "text", Text: ""}}
}

func readClaudeNonStream(c *gin.Context, resp *http.Response, modelName string) (Usage, int) {
	respBody, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusOK {
		c.Writer.WriteHeader(resp.StatusCode)
		c.Writer.Write(respBody)
		return Usage{}, resp.StatusCode
	}

	var cr struct {
		ID      string        `json:"id"`
		Content []claudeBlock `json:"content"`
		Usage   struct {
			InputTokens  int `json:"input_tokens"`
			OutputTokens int `json:"output_tokens"`
		} `json:"usage"`
		StopReason string `json:"stop_reason"`
	}
	if err := json.Unmarshal(respBody, &cr); err != nil {
		c.Writer.WriteHeader(http.StatusInternalServerError)
		return Usage{}, 500
	}

	text := ""
	for _, block := range cr.Content {
		if block.Type == "text" {
			text += block.Text
		}
	}

	finishReason := "stop"
	if cr.StopReason == "max_tokens" {
		finishReason = "length"
	}

	oaiResp := gin.H{
		"id":      "chatcmpl-" + cr.ID,
		"object":  "chat.completion",
		"created": time.Now().Unix(),
		"model":   modelName,
		"choices": []gin.H{{
			"index":         0,
			"message":       gin.H{"role": "assistant", "content": text},
			"finish_reason": finishReason,
		}},
		"usage": gin.H{
			"prompt_tokens":     cr.Usage.InputTokens,
			"completion_tokens": cr.Usage.OutputTokens,
			"total_tokens":      cr.Usage.InputTokens + cr.Usage.OutputTokens,
		},
	}

	c.Writer.Header().Set("Content-Type", "application/json")
	c.Writer.WriteHeader(http.StatusOK)
	json.NewEncoder(c.Writer).Encode(oaiResp)

	return Usage{PromptTokens: cr.Usage.InputTokens, CompletionTokens: cr.Usage.OutputTokens}, http.StatusOK
}

func readClaudeStream(c *gin.Context, resp *http.Response, modelName string) (Usage, int) {
	c.Writer.Header().Set("Content-Type", "text/event-stream")
	c.Writer.Header().Set("Cache-Control", "no-cache")
	c.Writer.Header().Set("X-Accel-Buffering", "no")
	c.Writer.WriteHeader(http.StatusOK)

	flusher, canFlush := c.Writer.(http.Flusher)
	chatID := "chatcmpl-" + uuid.New().String()

	var usage Usage
	scanner := bufio.NewScanner(resp.Body)

	writeChunk := func(content string, finishReason *string) {
		delta := gin.H{}
		if content != "" {
			delta["content"] = content
		}
		chunk := gin.H{
			"id":      chatID,
			"object":  "chat.completion.chunk",
			"created": time.Now().Unix(),
			"model":   modelName,
			"choices": []gin.H{{
				"index":         0,
				"delta":         delta,
				"finish_reason": finishReason,
			}},
		}
		if b, err := json.Marshal(chunk); err == nil {
			fmt.Fprintf(c.Writer, "data: %s\n\n", b)
			if canFlush {
				flusher.Flush()
			}
		}
	}

	// Send role header chunk
	writeChunk("", nil)

	for scanner.Scan() {
		line := scanner.Text()
		if !strings.HasPrefix(line, "data: ") {
			continue
		}
		data := strings.TrimPrefix(line, "data: ")

		var event map[string]interface{}
		if err := json.Unmarshal([]byte(data), &event); err != nil {
			continue
		}

		switch event["type"] {
		case "message_start":
			if msg, ok := event["message"].(map[string]interface{}); ok {
				if u, ok := msg["usage"].(map[string]interface{}); ok {
					if v, ok := u["input_tokens"].(float64); ok {
						usage.PromptTokens = int(v)
					}
				}
			}

		case "content_block_delta":
			if delta, ok := event["delta"].(map[string]interface{}); ok {
				if deltaType, _ := delta["type"].(string); deltaType == "text_delta" {
					if text, ok := delta["text"].(string); ok {
						writeChunk(text, nil)
					}
				}
			}

		case "message_delta":
			if u, ok := event["usage"].(map[string]interface{}); ok {
				if v, ok := u["output_tokens"].(float64); ok {
					usage.CompletionTokens = int(v)
				}
			}
			stop := "stop"
			writeChunk("", &stop)

		case "message_stop":
			fmt.Fprintf(c.Writer, "data: [DONE]\n\n")
			if canFlush {
				flusher.Flush()
			}
		}
	}

	return usage, http.StatusOK
}
