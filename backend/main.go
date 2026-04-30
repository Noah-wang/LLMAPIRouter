package main

import (
	"fmt"
	"log"

	"github.com/gin-gonic/gin"
	"github.com/sundh/claw-api/config"
	"github.com/sundh/claw-api/database"
	"github.com/sundh/claw-api/router"
)

func main() {
	database.Init()

	r := gin.Default()
	router.Setup(r)

	addr := fmt.Sprintf("%s:%s", config.Host, config.Port)
	log.Printf("Claw API starting on %s", addr)
	if err := r.Run(addr); err != nil {
		log.Fatal(err)
	}
}
