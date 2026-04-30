package router

import (
	"github.com/gin-gonic/gin"
	"github.com/sundh/claw-api/api"
	"github.com/sundh/claw-api/api/admin"
	"github.com/sundh/claw-api/api/user"
	"github.com/sundh/claw-api/middleware"
	"github.com/sundh/claw-api/relay"
)

func Setup(r *gin.Engine) {
	r.Use(middleware.CORS())

	// Public
	pub := r.Group("/api")
	{
		pub.POST("/auth/login", api.Login)
		pub.POST("/auth/register", api.Register)
		pub.GET("/settings/public", api.PublicSettings)
		pub.POST("/device/auth", user.DeviceAuth)
	}

	// User routes
	u := r.Group("/api/user")
	u.Use(middleware.RequireAuth())
	{
		u.GET("/profile", user.GetProfile)
		u.PUT("/profile", user.UpdateProfile)
		u.GET("/tokens", user.ListMyTokens)
		u.POST("/tokens", user.CreateMyToken)
		u.PUT("/tokens/:id", user.UpdateMyToken)
		u.DELETE("/tokens/:id", user.DeleteMyToken)
		u.GET("/usage", user.GetMyUsage)
		u.POST("/redeem", user.Redeem)
		u.GET("/models", user.ListModels)
		u.POST("/device/bind", user.BindDevice)
		u.DELETE("/device/bind", user.UnbindDevice)
	}

	// Admin routes
	a := r.Group("/api/admin")
	a.Use(middleware.RequireAdmin())
	{
		a.GET("/dashboard", admin.Dashboard)

		a.GET("/channels", admin.ListChannels)
		a.POST("/channels", admin.CreateChannel)
		a.PUT("/channels/:id", admin.UpdateChannel)
		a.DELETE("/channels/:id", admin.DeleteChannel)
		a.POST("/channels/:id/test", admin.TestChannel)
		a.POST("/channels/fetch-models", admin.FetchModels)
		a.POST("/channels/sync-all-models", admin.SyncAllModels)

		a.GET("/tokens", admin.ListTokens)
		a.POST("/tokens", admin.CreateToken)
		a.POST("/tokens/batch", admin.BatchCreateTokens)
		a.PUT("/tokens/:id", admin.UpdateToken)
		a.DELETE("/tokens/:id", admin.DeleteToken)

		a.GET("/users", admin.ListUsers)
		a.POST("/users", admin.CreateUser)
		a.PUT("/users/:id", admin.UpdateUser)
		a.DELETE("/users/:id", admin.DeleteUser)
		a.POST("/users/:id/recharge", admin.RechargeUser)

		a.GET("/logs", admin.ListLogs)

		a.GET("/redeem", admin.ListRedeemCodes)
		a.POST("/redeem", admin.GenerateRedeemCodes)
		a.DELETE("/redeem/:id", admin.DeleteRedeemCode)

		a.GET("/settings", admin.GetSettings)
		a.PUT("/settings", admin.UpdateSettings)
	}

	// Relay — OpenAI-compatible endpoints
	v1 := r.Group("/v1")
	{
		v1.POST("/chat/completions", relay.RelayHandler)
		v1.POST("/completions", relay.RelayHandler)
		v1.POST("/embeddings", relay.RelayHandler)
		v1.GET("/models", relay.ModelsHandler)
	}
}
