package controller

import (
	"encoding/csv"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/model"

	"github.com/gin-gonic/gin"
)

// 用量报表接口。仅管理员可访问，返回的数据不含任何 prompt 原文。

// parseUsageReportFilter 从 query 参数解析筛选条件
func parseUsageReportFilter(c *gin.Context) model.UsageReportFilter {
	parseTimestamp := func(key string) int64 {
		value, err := strconv.ParseInt(c.Query(key), 10, 64)
		if err != nil || value < 0 {
			return 0
		}
		return value
	}

	return model.UsageReportFilter{
		StartAt:   parseTimestamp("start_timestamp"),
		EndAt:     parseTimestamp("end_timestamp"),
		Username:  strings.TrimSpace(c.Query("username")),
		Group:     strings.TrimSpace(c.Query("group")),
		ModelName: strings.TrimSpace(c.Query("model_name")),
		Category:  strings.TrimSpace(c.Query("category")),
	}
}

// GetUsageReport 按维度聚合用量，dimension 取值见 model.UsageReportDimensions
func GetUsageReport(c *gin.Context) {
	dimension := strings.TrimSpace(c.DefaultQuery("dimension", "category"))

	rows, err := model.GetUsageReport(dimension, parseUsageReportFilter(c))
	if err != nil {
		c.JSON(http.StatusOK, gin.H{
			"success": false,
			"message": err.Error(),
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data": gin.H{
			"dimension":  dimension,
			"rows":       rows,
			"dimensions": model.UsageReportDimensions(),
			"categories": model.UsageCategories(),
		},
	})
}

// csvExportHeader 导出表头，顺序与 writeUsageDetailRow 一一对应
var csvExportHeader = []string{
	"时间", "用户", "分组", "令牌名称", "模型", "用途分类",
	"输入 tokens", "输出 tokens", "总 tokens", "消耗额度", "耗时(秒)",
}

// ExportUsageReport 把明细导出成 CSV
func ExportUsageReport(c *gin.Context) {
	limit, err := strconv.Atoi(c.DefaultQuery("limit", "0"))
	if err != nil {
		limit = 0
	}

	rows, err := model.GetUsageDetails(parseUsageReportFilter(c), limit)
	if err != nil {
		c.JSON(http.StatusOK, gin.H{
			"success": false,
			"message": err.Error(),
		})
		return
	}

	filename := fmt.Sprintf("usage-report-%s.csv", time.Now().Format("20060102-150405"))
	setAttachmentFilename(c, filename, filename)
	c.Header("Content-Type", "text/csv; charset=utf-8")
	c.Status(http.StatusOK)

	// UTF-8 BOM，否则 Excel 打开中文表头会乱码
	_, _ = c.Writer.WriteString("\xEF\xBB\xBF")

	writer := csv.NewWriter(c.Writer)
	defer writer.Flush()

	if err := writer.Write(csvExportHeader); err != nil {
		return
	}
	for _, row := range rows {
		if err := writer.Write(usageDetailToRecord(row)); err != nil {
			return
		}
	}
}

// usageDetailToRecord 把一行明细转成 CSV 字段
func usageDetailToRecord(row *model.UsageDetailRow) []string {
	return []string{
		time.Unix(row.CreatedAt, 0).Format("2006-01-02 15:04:05"),
		row.Username,
		row.Group,
		row.TokenName,
		row.ModelName,
		row.Category,
		strconv.Itoa(row.PromptTokens),
		strconv.Itoa(row.CompletionTokens),
		strconv.Itoa(row.PromptTokens + row.CompletionTokens),
		strconv.Itoa(row.Quota),
		strconv.Itoa(row.UseTime),
	}
}
