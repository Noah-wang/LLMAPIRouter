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

type geminiRequest struct {
	Contents          []geminiContent `json:"contents"`
	SystemInstruction *geminiContent  `json:"system_instruction,omitempty"`
	GenerationConfig  *geminiConfig   `json:"generation_config,omitempty"`
}

type geminiContent struct {
	Role  string       `json:"role,omitempty"`
	Parts []geminiPart `json:"parts"`
}

type geminiPart struct {
	Text string `json:"text"`
}

type geminiConfig struct {
	MaxOutputTokens *int     `json:"maxOutputTokens,omitempty"`
	Temperature     *float64 `json:"temperature,omitempty"`
	TopP            *float64 `json:"topP,omitempty"`
}

func ForwardGemini(c *gin.Context, ch *model.Channel, body []byte, stream bool) (Usage, int) {
	var oaiReq openAIRequest
	if err := json.Unmarshal(body, &oaiReq); err != nil {
		respondError(c, http.StatusBadRequest, "invalid_request_error", "无效的请求格式")
		return Usage{}, 400
	}

	gReq := convertToGeminiRequest(oaiReq)
	gBody, _ := json.Marshal(gReq)

	modelName := oaiReq.Model
	if !strings.HasPrefix(modelName, "models/") {
		modelName = "models/" + modelName
	}

	action := "generateContent"
	if stream {
		action = "streamGenerateContent?alt=sse"
	}
	upstreamURL := fmt.Sprintf("%s/v1beta/%s:%s&key=%s",
		ch.EffectiveBaseURL(), modelName, action, ch.Key)

	req, err := http.NewRequest("POST", upstreamURL, bytes.NewReader(gBody))
	if err != nil {
		respondError(c, http.StatusInternalServerError, "internal_error", "构建请求失败")
		return Usage{}, 500
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := httpClient.Do(req)
	if err != nil {
		respondError(c, http.StatusBadGateway, "upstream_error", "上游请求失败: "+err.Error())
		return Usage{}, 502
	}
	defer resp.Body.Close()

	if !stream {
		return readGeminiNonStream(c, resp, oaiReq.Model)
	}
	return readGeminiStream(c, resp, oaiReq.Model)
}

func convertToGeminiRequest(oai openAIRequest) geminiRequest {
	gr := geminiRequest{}
	if oai.MaxTokens != nil || oai.Temperature != nil || oai.TopP != nil {
		gr.GenerationConfig = &geminiConfig{
			MaxOutputTokens: oai.MaxTokens,
			Temperature:     oai.Temperature,
			TopP:            oai.TopP,
		}
	}

	for _, msg := range oai.Messages {
		text := extractText(msg.Content)
		if msg.Role == "system" {
			gr.SystemInstruction = &geminiContent{
				Parts: []geminiPart{{Text: text}},
			}
			continue
		}
		role := "user"
		if msg.Role == "assistant" {
			role = "model"
		}
		gr.Contents = append(gr.Contents, geminiContent{
			Role:  role,
			Parts: []geminiPart{{Text: text}},
		})
	}
	return gr
}

func readGeminiNonStream(c *gin.Context, resp *http.Response, modelName string) (Usage, int) {
	respBody, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusOK {
		c.Writer.WriteHeader(resp.StatusCode)
		c.Writer.Write(respBody)
		return Usage{}, resp.StatusCode
	}

	var gr struct {
		Candidates []struct {
			Content struct {
				Parts []struct {
					Text string `json:"text"`
				} `json:"parts"`
			} `json:"content"`
			FinishReason string `json:"finishReason"`
		} `json:"candidates"`
		UsageMetadata struct {
			PromptTokenCount     int `json:"promptTokenCount"`
			CandidatesTokenCount int `json:"candidatesTokenCount"`
			TotalTokenCount      int `json:"totalTokenCount"`
		} `json:"usageMetadata"`
	}
	if err := json.Unmarshal(respBody, &gr); err != nil || len(gr.Candidates) == 0 {
		c.Writer.WriteHeader(http.StatusInternalServerError)
		return Usage{}, 500
	}

	text := ""
	for _, p := range gr.Candidates[0].Content.Parts {
		text += p.Text
	}
	finishReason := "stop"
	if gr.Candidates[0].FinishReason == "MAX_TOKENS" {
		finishReason = "length"
	}

	oaiResp := gin.H{
		"id":      "chatcmpl-" + uuid.New().String(),
		"object":  "chat.completion",
		"created": time.Now().Unix(),
		"model":   modelName,
		"choices": []gin.H{{
			"index":         0,
			"message":       gin.H{"role": "assistant", "content": text},
			"finish_reason": finishReason,
		}},
		"usage": gin.H{
			"prompt_tokens":     gr.UsageMetadata.PromptTokenCount,
			"completion_tokens": gr.UsageMetadata.CandidatesTokenCount,
			"total_tokens":      gr.UsageMetadata.TotalTokenCount,
		},
	}

	c.Writer.Header().Set("Content-Type", "application/json")
	c.Writer.WriteHeader(http.StatusOK)
	json.NewEncoder(c.Writer).Encode(oaiResp)

	return Usage{
		PromptTokens:     gr.UsageMetadata.PromptTokenCount,
		CompletionTokens: gr.UsageMetadata.CandidatesTokenCount,
	}, http.StatusOK
}

func readGeminiStream(c *gin.Context, resp *http.Response, modelName string) (Usage, int) {
	c.Writer.Header().Set("Content-Type", "text/event-stream")
	c.Writer.Header().Set("Cache-Control", "no-cache")
	c.Writer.Header().Set("X-Accel-Buffering", "no")
	c.Writer.WriteHeader(http.StatusOK)

	flusher, canFlush := c.Writer.(http.Flusher)
	chatID := "chatcmpl-" + uuid.New().String()
	var usage Usage

	scanner := bufio.NewScanner(resp.Body)
	for scanner.Scan() {
		line := scanner.Text()
		if !strings.HasPrefix(line, "data: ") {
			continue
		}
		data := strings.TrimPrefix(line, "data: ")

		var gr struct {
			Candidates []struct {
				Content struct {
					Parts []struct {
						Text string `json:"text"`
					} `json:"parts"`
				} `json:"content"`
				FinishReason string `json:"finishReason"`
			} `json:"candidates"`
			UsageMetadata struct {
				PromptTokenCount     int `json:"promptTokenCount"`
				CandidatesTokenCount int `json:"candidatesTokenCount"`
			} `json:"usageMetadata"`
		}
		if err := json.Unmarshal([]byte(data), &gr); err != nil {
			continue
		}

		if gr.UsageMetadata.PromptTokenCount > 0 {
			usage.PromptTokens = gr.UsageMetadata.PromptTokenCount
			usage.CompletionTokens = gr.UsageMetadata.CandidatesTokenCount
		}

		if len(gr.Candidates) > 0 {
			text := ""
			for _, p := range gr.Candidates[0].Content.Parts {
				text += p.Text
			}

			chunk := gin.H{
				"id":      chatID,
				"object":  "chat.completion.chunk",
				"created": time.Now().Unix(),
				"model":   modelName,
				"choices": []gin.H{{
					"index":         0,
					"delta":         gin.H{"content": text},
					"finish_reason": nil,
				}},
			}
			if gr.Candidates[0].FinishReason != "" {
				chunk["choices"].([]gin.H)[0]["finish_reason"] = "stop"
			}

			if b, err := json.Marshal(chunk); err == nil {
				fmt.Fprintf(c.Writer, "data: %s\n\n", b)
				if canFlush {
					flusher.Flush()
				}
			}
		}
	}

	fmt.Fprintf(c.Writer, "data: [DONE]\n\n")
	if canFlush {
		flusher.Flush()
	}
	return usage, http.StatusOK
}
