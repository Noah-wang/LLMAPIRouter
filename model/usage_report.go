package model

import (
	"fmt"
	"strings"

	"gorm.io/gorm"
)

// 用量报表：按用户 / 分组 / 模型 / 用途聚合消费日志。
// 数据全部来自 logs 表已有字段，不引入任何 prompt 原文。

// UsageReportFilter 报表查询条件。StartAt / EndAt 为 Unix 秒，0 表示不限。
type UsageReportFilter struct {
	StartAt   int64
	EndAt     int64
	Username  string
	Group     string
	ModelName string
	Category  string
}

// UsageReportRow 一行聚合结果。Dimension 的含义由查询时选择的维度决定。
type UsageReportRow struct {
	Dimension        string `json:"dimension"`
	RequestCount     int64  `json:"request_count"`
	PromptTokens     int64  `json:"prompt_tokens"`
	CompletionTokens int64  `json:"completion_tokens"`
	TotalTokens      int64  `json:"total_tokens"`
	Quota            int64  `json:"quota"`
	UserCount        int64  `json:"user_count"`
}

// 允许聚合的维度白名单。直接拼接列名到 SQL，必须严格限制取值。
var usageReportDimensions = map[string]string{
	"user":     "username",
	"group":    commonGroupCol,
	"model":    "model_name",
	"category": "category",
}

// UsageReportDimensions 返回支持的聚合维度，供前端渲染选择器
func UsageReportDimensions() []string {
	return []string{"user", "group", "model", "category"}
}

// GetUsageReport 按指定维度聚合消费日志。
// dimension 必须是 usageReportDimensions 的键，否则返回错误。
func GetUsageReport(dimension string, filter UsageReportFilter) ([]*UsageReportRow, error) {
	column, ok := usageReportDimensions[dimension]
	if !ok {
		return nil, fmt.Errorf("unsupported report dimension: %s", dimension)
	}

	query := LOG_DB.Table("logs").
		Select(strings.Join([]string{
			column + " as dimension",
			"count(*) as request_count",
			"ifnull(sum(prompt_tokens),0) as prompt_tokens",
			"ifnull(sum(completion_tokens),0) as completion_tokens",
			"ifnull(sum(prompt_tokens),0) + ifnull(sum(completion_tokens),0) as total_tokens",
			"ifnull(sum(quota),0) as quota",
			"count(distinct user_id) as user_count",
		}, ", ")).
		Where("type = ?", LogTypeConsume)

	query = applyUsageReportFilter(query, filter)

	rows := make([]*UsageReportRow, 0)
	err := query.Group(column).Order("total_tokens desc").Find(&rows).Error
	if err != nil {
		return nil, err
	}

	// 早期日志没有分类字段，统一显示为 other，避免报表出现空白维度
	for _, row := range rows {
		if row.Dimension == "" {
			row.Dimension = CategoryOther
		}
	}
	return rows, nil
}

// applyUsageReportFilter 把筛选条件套到查询上
func applyUsageReportFilter(query *gorm.DB, filter UsageReportFilter) *gorm.DB {
	if filter.StartAt > 0 {
		query = query.Where("created_at >= ?", filter.StartAt)
	}
	if filter.EndAt > 0 {
		query = query.Where("created_at <= ?", filter.EndAt)
	}
	if filter.Username != "" {
		query = query.Where("username = ?", filter.Username)
	}
	if filter.Group != "" {
		query = query.Where(commonGroupCol+" = ?", filter.Group)
	}
	if filter.ModelName != "" {
		query = query.Where("model_name = ?", filter.ModelName)
	}
	if filter.Category != "" {
		query = query.Where("category = ?", filter.Category)
	}
	return query
}

// UsageDetailRow 导出用的明细行，同样不含 prompt 原文
type UsageDetailRow struct {
	CreatedAt        int64  `json:"created_at"`
	Username         string `json:"username"`
	Group            string `json:"group"`
	TokenName        string `json:"token_name"`
	ModelName        string `json:"model_name"`
	Category         string `json:"category"`
	PromptTokens     int    `json:"prompt_tokens"`
	CompletionTokens int    `json:"completion_tokens"`
	Quota            int    `json:"quota"`
	UseTime          int    `json:"use_time"`
}

// GetUsageDetails 拉取导出用的明细。limit 上限由调用方控制，避免一次导出打爆内存。
func GetUsageDetails(filter UsageReportFilter, limit int) ([]*UsageDetailRow, error) {
	if limit <= 0 || limit > maxUsageExportRows {
		limit = maxUsageExportRows
	}

	query := LOG_DB.Table("logs").
		Select(strings.Join([]string{
			"created_at", "username", commonGroupCol + " as `group`", "token_name",
			"model_name", "category", "prompt_tokens", "completion_tokens",
			"quota", "use_time",
		}, ", ")).
		Where("type = ?", LogTypeConsume)

	query = applyUsageReportFilter(query, filter)

	rows := make([]*UsageDetailRow, 0)
	err := query.Order("created_at desc").Limit(limit).Find(&rows).Error
	return rows, err
}

// maxUsageExportRows 单次导出的硬上限
const maxUsageExportRows = 100000
