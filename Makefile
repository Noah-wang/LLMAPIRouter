.PHONY: dev install backend consumer pro

# 同时启动所有服务（需要三个终端）
dev:
	@echo "请分别在三个终端窗口运行以下命令："
	@echo "  make backend   → 后端 API (端口 8080)"
	@echo "  make consumer  → 大众界面 (端口 5173)"
	@echo "  make pro       → 专业界面 (端口 5174)"

# 安装前端依赖
install:
	cd frontend-consumer && npm install
	cd frontend-pro && npm install

# 启动后端
backend:
	cd backend && go run .

# 启动大众界面
consumer:
	cd frontend-consumer && npm run dev

# 启动专业界面
pro:
	cd frontend-pro && npm run dev

# 构建前端
build:
	cd frontend-consumer && npm run build
	cd frontend-pro && npm run build

# Docker 一键启动（需要先安装 Go 并 go mod tidy）
docker:
	docker-compose up --build
