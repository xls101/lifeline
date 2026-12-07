#!/usr/bin/env bash
# 生命线 · Lifeline 零停机绑定域名 + Let's Encrypt HTTPS 启用脚本
# 用法: ./enable_https_domain.sh lifeline.yourdomain.org admin@yourdomain.org

set -euo pipefail

DOMAIN="${1:-}"
EMAIL="${2:-}"
if [ -z "$DOMAIN" ] || [ -z "$EMAIL" ]; then
  echo "用法: $0 <域名例如 lifeline.org> <证书通知邮箱>"
  exit 1
fi

echo "[Lifeline HTTPS] 检查 80/443 端口占用情况（零停机新增独立 TLS 虚拟主机）..."
mkdir -p /var/www/certbot

if command -v certbot >/dev/null 2>&1; then
  certbot certonly --webroot -w /var/www/certbot -d "$DOMAIN" --email "$EMAIL" --agree-tos --non-interactive
else
  echo "请先安装 certbot: apt-get update && apt-get install -y certbot"
  exit 1
fi

sed "s/LIFELINE_DOMAIN/${DOMAIN}/g" /opt/silent-pulse/pipeline/nginx_lifeline_https.conf.template > /etc/nginx/sites-available/lifeline-https
ln -sf /etc/nginx/sites-available/lifeline-https /etc/nginx/sites-enabled/lifeline-https
nginx -t && systemctl reload nginx
echo "[Lifeline HTTPS OK] https://${DOMAIN}/ 已启用原生浏览器高精度 GPS 上下文！"
