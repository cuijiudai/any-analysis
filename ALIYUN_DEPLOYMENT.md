# 阿里云部署实施指南

## 架构概览

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   阿里云 OSS    │     │   阿里云 ECS    │     │  阿里云 RDS     │
│  (前端静态资源)  │────▶│  (NestJS后端)   │────▶│   (MySQL 8.0)   │
└─────────────────┘     └─────────────────┘     └─────────────────┘
         │                      │
         └──────────┬───────────┘
                    ▼
            ┌─────────────────┐
            │   阿里云 CDN    │
            │   (可选加速)     │
            └─────────────────┘
```

## 方案选择

| 方案              | 适用场景   | 月成本估算 |
| ----------------- | ---------- | ---------- |
| 方案 A: ECS 单机  | 个人/测试  | ¥100-200   |
| 方案 B: ECS + RDS | 小型生产   | ¥300-500   |
| 方案 C: 容器服务  | 中大型生产 | ¥500+      |

以下以 **方案 B (ECS + RDS)** 为例，这是最常见的生产部署方式。

---

## 第一步：购买阿里云资源

### 1.1 购买 RDS MySQL

1. 登录阿里云控制台 → 云数据库 RDS → 创建实例
2. 配置选择：

   - 数据库类型：MySQL 8.0
   - 系列：基础版（测试）或 高可用版（生产）
   - 规格：1 核 2G 起步
   - 存储：20GB SSD 起步
   - 网络：选择 VPC（记住 VPC 和交换机）

3. 创建完成后，进入实例详情：

   - 设置白名单：添加 ECS 内网 IP 或 `0.0.0.0/0`（测试用，生产环境请限制）
   - 创建数据库账号和密码
   - 创建数据库：`data_fetch_analysis`，字符集选 `utf8mb4`

4. 记录连接信息：
   ```
   内网地址：rm-xxxxx.mysql.rds.aliyuncs.com
   端口：3306
   用户名：your_username
   密码：your_password
   数据库名：data_fetch_analysis
   ```

### 1.2 购买 ECS 服务器

1. 云服务器 ECS → 创建实例
2. 配置选择：

   - 地域：与 RDS 相同
   - 规格：2 核 4G 起步（推荐 ecs.c6.large）
   - 镜像：Ubuntu 22.04 LTS 或 CentOS 8
   - 系统盘：40GB SSD
   - 网络：与 RDS 相同的 VPC
   - 公网 IP：分配（或后续绑定弹性 IP）
   - 带宽：按量付费 或 5Mbps 固定带宽

3. 安全组配置（入方向规则）：
   ```
   端口 22    - SSH（限制来源IP更安全）
   端口 80    - HTTP
   端口 443   - HTTPS
   端口 3001  - 后端API（可选，如果不用Nginx代理）
   ```

### 1.3 购买域名和 SSL 证书（可选但推荐）

1. 域名注册 → 购买域名
2. SSL 证书 → 申请免费 DV 证书（或购买付费证书）
3. 域名解析 → 添加 A 记录指向 ECS 公网 IP

---

## 第二步：配置 ECS 服务器环境

### 2.1 SSH 连接服务器

```bash
ssh root@你的ECS公网IP
```

### 2.2 安装 Node.js 18+

```bash
# 安装 nvm
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.0/install.sh | bash
source ~/.bashrc

# 安装 Node.js 18
nvm install 18
nvm use 18
nvm alias default 18

# 验证
node -v  # 应显示 v18.x.x
npm -v
```

### 2.3 安装 Nginx

```bash
# Ubuntu
apt update && apt install -y nginx

# CentOS
yum install -y nginx

# 启动并设置开机自启
systemctl start nginx
systemctl enable nginx
```

### 2.4 安装 PM2（进程管理）

```bash
npm install -g pm2
```

### 2.5 安装 Git

```bash
# Ubuntu
apt install -y git

# CentOS
yum install -y git
```

---

## 第三步：部署后端

### 3.1 克隆代码

```bash
cd /var/www
git clone 你的仓库地址 data-fetch-analysis
cd data-fetch-analysis
```

### 3.2 配置环境变量

```bash
# 创建生产环境配置
cat > .env << 'EOF'
# 数据库配置 - 使用 RDS 内网地址
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USERNAME=any_analysis
DB_PASSWORD=bzCErRbXscMYMdGh
DB_DATABASE=any_analysis
DB_TYPE=mysql

# 应用配置
NODE_ENV=production
PORT=3001

# 前端URL
FRONTEND_URL=https://shuju.shop

# JWT密钥（生成一个强密钥）
JWT_SECRET=3Q8q9v2X7y6B1c4D5e0FgHjKlMnOpQrS
EOF
```

生成 JWT_SECRET：

```bash
openssl rand -base64 32
```

### 3.3 安装依赖并构建

```bash
# 安装所有依赖
npm run install:all

# 构建后端
npm run build:backend

# 初始化数据库
cd backend
npm run db:migrate
npm run db:seed
cd ..
```

### 3.4 使用 PM2 启动后端

```bash
# 创建 PM2 配置文件
cat > ecosystem.config.js << 'EOF'
module.exports = {
  apps: [{
    name: 'data-fetch-backend',
    cwd: './',
    script: 'dist/src/main.js',
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '1G',
    env: {
      NODE_ENV: 'production',
      PORT: 3001
    }
  }]
};
EOF

# 启动
pm2 start ecosystem.config.js

# 保存进程列表，开机自启
pm2 save
pm2 startup
```

### 3.5 验证后端运行

```bash
# 查看状态
pm2 status

# 查看日志
pm2 logs data-fetch-backend

# 测试接口
curl http://localhost:3001/api/health
```

---

## 第四步：部署前端

### 4.1 构建前端

```bash
cd /www/wwwroot/any-analysis/

# 构建前端（生产环境）
npm run build:frontend
```

构建产物在 `frontend/build` 目录。

### 4.2 配置 Nginx

```bash
# 创建 Nginx 配置
cat > /etc/nginx/sites-available/data-fetch-analysis << 'EOF'
server {
    listen 80;
    server_name 你的域名.com;  # 或 ECS公网IP

    # 前端静态文件
    root /var/www/data-fetch-analysis/frontend/build;
    index index.html;

    # 前端路由支持（React Router）
    location / {
        try_files $uri $uri/ /index.html;
    }

    # API 代理到后端
    location /api {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }

    # WebSocket 支持（进度推送）
    location /socket.io {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    # Gzip 压缩
    gzip on;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml;
}
EOF

# 启用配置
ln -sf /etc/nginx/sites-available/data-fetch-analysis /etc/nginx/sites-enabled/

# 删除默认配置（可选）
rm -f /etc/nginx/sites-enabled/default

# 测试配置
nginx -t

# 重载 Nginx
systemctl reload nginx
```

### 4.3 配置 HTTPS（推荐）

如果有 SSL 证书：

```bash
# 上传证书到服务器
mkdir -p /etc/nginx/ssl
# 将证书文件上传到 /etc/nginx/ssl/

# 修改 Nginx 配置支持 HTTPS
cat > /etc/nginx/sites-available/data-fetch-analysis << 'EOF'
# HTTP 重定向到 HTTPS
server {
    listen 80;
    server_name 你的域名.com;
    return 301 https://$server_name$request_uri;
}

# HTTPS 配置
server {
    listen 443 ssl http2;
    server_name 你的域名.com;

    ssl_certificate /etc/nginx/ssl/你的证书.pem;
    ssl_certificate_key /etc/nginx/ssl/你的私钥.key;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers HIGH:!aNULL:!MD5;

    root /var/www/data-fetch-analysis/frontend/build;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /socket.io {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
    }

    gzip on;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml;
}
EOF

nginx -t && systemctl reload nginx
```

---

## 第五步：验证部署

### 5.1 检查服务状态

```bash
# 后端状态
pm2 status

# Nginx 状态
systemctl status nginx

# 端口监听
netstat -tlnp | grep -E '80|443|3001'
```

### 5.2 访问测试

1. 浏览器访问：`http://你的域名.com` 或 `http://ECS公网IP`
2. 检查 API：`http://你的域名.com/api/health`
3. 登录测试：使用默认账号测试登录功能

---

## 第六步：运维配置

### 6.1 日志管理

```bash
# PM2 日志轮转
pm2 install pm2-logrotate
pm2 set pm2-logrotate:max_size 10M
pm2 set pm2-logrotate:retain 7
```

### 6.2 自动更新部署脚本

```bash
cat > /var/www/data-fetch-analysis/deploy.sh << 'EOF'
#!/bin/bash
set -e

cd /var/www/data-fetch-analysis

echo "拉取最新代码..."
git pull origin main

echo "安装依赖..."
npm run install:all

echo "构建后端..."
npm run build:backend

echo "构建前端..."
npm run build:frontend

echo "运行数据库迁移..."
cd backend && npm run db:migrate && cd ..

echo "重启后端服务..."
pm2 restart data-fetch-backend

echo "部署完成！"
EOF

chmod +x /var/www/data-fetch-analysis/deploy.sh
```

后续更新只需执行：

```bash
/var/www/data-fetch-analysis/deploy.sh
```

### 6.3 监控告警（可选）

1. 阿里云云监控 → 创建报警规则
2. 监控项：CPU、内存、磁盘、网络
3. 设置告警阈值和通知方式

---

## 常见问题排查

### 问题 1：无法连接数据库

```bash
# 检查 RDS 白名单是否包含 ECS IP
# 检查 VPC 网络是否一致
# 测试连接
mysql -h rm-xxxxx.mysql.rds.aliyuncs.com -u username -p
```

### 问题 2：前端页面空白

```bash
# 检查构建产物
ls -la /var/www/data-fetch-analysis/frontend/build

# 检查 Nginx 配置
nginx -t
cat /var/log/nginx/error.log
```

### 问题 3：API 返回 502

```bash
# 检查后端是否运行
pm2 status
pm2 logs data-fetch-backend

# 检查端口
curl http://localhost:3001/api/health
```

### 问题 4：WebSocket 连接失败

```bash
# 确保 Nginx 配置了 /socket.io 代理
# 检查安全组是否开放相应端口
```

---

## 成本优化建议

1. **按量付费**：测试阶段使用按量付费，稳定后转包年包月
2. **预留实例**：长期使用可购买预留实例券
3. **OSS + CDN**：前端静态资源可迁移到 OSS + CDN，减轻 ECS 压力
4. **自动伸缩**：流量大时可配置弹性伸缩

---

## 备份策略

1. **RDS 自动备份**：开启 RDS 自动备份，保留 7 天
2. **代码备份**：确保代码在 Git 仓库中
3. **配置备份**：定期备份 `.env` 和 Nginx 配置

```bash
# 手动备份配置
tar -czvf backup-config-$(date +%Y%m%d).tar.gz .env ecosystem.config.js /etc/nginx/sites-available/
```
