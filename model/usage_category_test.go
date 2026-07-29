package model

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestClassifyByText(t *testing.T) {
	cases := []struct {
		name string
		text string
		want string
	}{
		{"代码围栏", "帮我看看这段\n```go\nfunc main() {}\n```", CategoryCode},
		{"报错堆栈", "Traceback (most recent call last): NameError", CategoryCode},
		{"代码关键词", "这个函数有个 bug，帮我调试一下", CategoryCode},
		{"SQL 语句", "select name from users where id = 1", CategoryData},
		{"数据分析", "帮我做个数据分析，算下同比", CategoryData},
		{"翻译", "把这段话翻译成英文", CategoryTranslate},
		{"英文翻译", "Please translate this paragraph", CategoryTranslate},
		{"写作", "帮我写一篇公众号文案", CategoryWriting},
		{"摘要", "帮我总结一下这份会议纪要", CategoryWriting},
		{"问答", "什么是量子计算", CategoryQA},
		{"英文问答", "how to boil an egg", CategoryQA},
		{"无法归类", "嗯嗯好的", CategoryOther},
		{"空文本", "", CategoryOther},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := classifyByText(tc.text); got != tc.want {
				t.Errorf("classifyByText(%q) = %q, want %q", tc.text, got, tc.want)
			}
		})
	}
}

func TestClassifyByTextPrioritisesStructure(t *testing.T) {
	// 同时含"翻译"关键词和代码围栏时，结构化特征优先
	text := "帮我翻译这段注释\n```js\nconst a = 1\n```"
	if got := classifyByText(text); got != CategoryCode {
		t.Errorf("expected structural code signal to win, got %q", got)
	}
}

func TestClassifyByEndpoint(t *testing.T) {
	cases := []struct {
		name      string
		path      string
		modelName string
		want      string
	}{
		{"图像接口", "/v1/images/generations", "gpt-image-2", CategoryImage},
		{"音频接口", "/v1/audio/speech", "tts-1", CategoryAudio},
		{"向量接口", "/v1/embeddings", "text-embedding-3", CategoryEmbedding},
		{"重排接口", "/v1/rerank", "rerank-v1", CategoryEmbedding},
		{"按模型名判图像", "/v1/chat/completions", "nano-banana-pro", CategoryImage},
		{"按模型名判向量", "/v1/chat/completions", "Doubao-embedding", CategoryEmbedding},
		{"对话接口不预判", "/v1/chat/completions", "GreenToken-Qwen3-32B", ""},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Request = httptest.NewRequest(http.MethodPost, tc.path, nil)

			if got := classifyByEndpoint(c, tc.modelName); got != tc.want {
				t.Errorf("classifyByEndpoint(%s, %s) = %q, want %q",
					tc.path, tc.modelName, got, tc.want)
			}
		})
	}
}

func TestPromptTextFromJSON(t *testing.T) {
	cases := []struct {
		name string
		body string
		want string
	}{
		{
			"OpenAI 字符串 content",
			`{"model":"x","messages":[{"role":"user","content":"翻译这句话"}]}`,
			"翻译这句话",
		},
		{
			"多模态数组 content",
			`{"messages":[{"role":"user","content":[{"type":"text","text":"看看这张图"}]}]}`,
			"看看这张图",
		},
		{
			"补全式 prompt",
			`{"prompt":"写一首诗"}`,
			"写一首诗",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := promptTextFromJSON([]byte(tc.body))
			if got != tc.want {
				t.Errorf("promptTextFromJSON() = %q, want %q", got, tc.want)
			}
		})
	}
}

func TestPromptTextSkipsAssistantMessages(t *testing.T) {
	// 助手的历史回复不应参与用途判定，否则长对话会被回复内容带偏
	body := `{"messages":[
		{"role":"assistant","content":"这是我之前生成的代码 func main(){}"},
		{"role":"user","content":"帮我翻译成英文"}
	]}`
	got := promptTextFromJSON([]byte(body))
	if got != "帮我翻译成英文" {
		t.Errorf("assistant content should be skipped, got %q", got)
	}
	if classifyByText(got) != CategoryTranslate {
		t.Errorf("expected translate category, got %q", classifyByText(got))
	}
}

func TestExtractPromptTextWithoutCachedBodyReturnsEmpty(t *testing.T) {
	// context 里没有缓存正文时必须直接返回空，不能触发一次新的 body 读取
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", nil)

	if got := extractPromptText(c); got != "" {
		t.Errorf("expected empty result without cached body, got %q", got)
	}
}

func TestClassifyUsageNeverPanicsOnNilContext(t *testing.T) {
	// 计费落库绝不能因为分类失败而中断
	if got := ClassifyUsage(nil, "some-model"); got != CategoryOther {
		t.Errorf("expected %q for nil context, got %q", CategoryOther, got)
	}
}
