package model

// ModelPrice holds per-token cost in quota units.
// 1 quota unit = $0.000001 (1 millionth USD).
// InputPrice/OutputPrice = USD per 1M tokens (same unit as ModelInfo).
type ModelPrice struct {
	InputPrice  float64
	OutputPrice float64
}

// GetModelPrice returns pricing for a model, sourced from the registry first.
func GetModelPrice(modelName string) ModelPrice {
	if info, ok := ModelRegistryMap[modelName]; ok {
		return ModelPrice{InputPrice: info.InputPrice, OutputPrice: info.OutputPrice}
	}
	return ModelPrice{InputPrice: 1, OutputPrice: 2} // fallback
}

// CalcQuota computes quota units consumed for a request.
// quota unit = $0.000001, so cost = tokens * (pricePerMillion / 1_000_000) / 0.000001
//            = tokens * pricePerMillion / 1_000_000 * 1_000_000
//            = tokens * pricePerMillion
func CalcQuota(modelName string, promptTokens, completionTokens int) int64 {
	p := GetModelPrice(modelName)
	cost := float64(promptTokens)*p.InputPrice + float64(completionTokens)*p.OutputPrice
	return int64(cost)
}
