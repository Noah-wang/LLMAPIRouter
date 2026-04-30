package relay

import (
	"bufio"
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/sundh/claw-api/model"
)

// ForwardOpenAI handles all OpenAI-compatible channels (types 1, 2, 5-11).
func ForwardOpenAI(c *gin.Context, ch *model.Channel, body []byte, stream bool) (Usage, int) {
	// Inject stream_options to get usage in stream mode
	if stream {
		var raw map[string]interface{}
		if err := json.Unmarshal(body, &raw); err == nil {
			raw["stream_options"] = map[string]interface{}{"include_usage": true}
			if b, err := json.Marshal(raw); err == nil {
				body = b
			}
		}
	}

	path := c.Request.URL.Path // e.g. /v1/chat/completions
	base := strings.TrimRight(ch.EffectiveBaseURL(), "/")
	// If base URL already ends with /v1, strip it from path to avoid /v1/v1/...
	if strings.HasSuffix(base, "/v1") {
		path = "/" + strings.TrimPrefix(path, "/v1/")
	}
	upstreamURL := base + path

	req, err := http.NewRequest("POST", upstreamURL, bytes.NewReader(body))
	if err != nil {
		respondError(c, http.StatusInternalServerError, "internal_error", "构建上游请求失败")
		return Usage{}, 500
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+ch.Key)

	resp, err := httpClient.Do(req)
	if err != nil {
		respondError(c, http.StatusBadGateway, "upstream_error", "上游请求失败: "+err.Error())
		return Usage{}, 502
	}
	defer resp.Body.Close()

	// Copy response headers
	for k, vs := range resp.Header {
		for _, v := range vs {
			c.Writer.Header().Add(k, v)
		}
	}
	c.Writer.WriteHeader(resp.StatusCode)

	if !stream {
		return readOpenAINonStream(c, resp)
	}
	return readOpenAIStream(c, resp)
}

func readOpenAINonStream(c *gin.Context, resp *http.Response) (Usage, int) {
	respBody, _ := io.ReadAll(resp.Body)
	c.Writer.Write(respBody)

	var parsed struct {
		Usage struct {
			PromptTokens     int `json:"prompt_tokens"`
			CompletionTokens int `json:"completion_tokens"`
		} `json:"usage"`
	}
	json.Unmarshal(respBody, &parsed)
	return Usage{
		PromptTokens:     parsed.Usage.PromptTokens,
		CompletionTokens: parsed.Usage.CompletionTokens,
	}, resp.StatusCode
}

func readOpenAIStream(c *gin.Context, resp *http.Response) (Usage, int) {
	var usage Usage
	flusher, canFlush := c.Writer.(http.Flusher)

	scanner := bufio.NewScanner(resp.Body)
	for scanner.Scan() {
		line := scanner.Text()
		c.Writer.WriteString(line + "\n")
		if canFlush {
			flusher.Flush()
		}

		// Try to extract usage from the last data chunk
		if strings.HasPrefix(line, "data: ") {
			data := strings.TrimPrefix(line, "data: ")
			if data == "[DONE]" {
				continue
			}
			var chunk struct {
				Usage *struct {
					PromptTokens     int `json:"prompt_tokens"`
					CompletionTokens int `json:"completion_tokens"`
				} `json:"usage"`
			}
			if err := json.Unmarshal([]byte(data), &chunk); err == nil && chunk.Usage != nil {
				usage.PromptTokens = chunk.Usage.PromptTokens
				usage.CompletionTokens = chunk.Usage.CompletionTokens
			}
		}
	}
	return usage, resp.StatusCode
}
