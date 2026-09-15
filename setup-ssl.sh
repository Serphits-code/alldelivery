#!/bin/bash
set -e

echo "=== Configurando Nginx para deliciasdaquiteira.almeida.marketing ==="
cp /var/www/deliciasdaquiteira/deliciasdaquiteira.nginx.conf /etc/nginx/sites-available/deliciasdaquiteira.almeida.marketing
ln -sf /etc/nginx/sites-available/deliciasdaquiteira.almeida.marketing /etc/nginx/sites-enabled/deliciasdaquiteira.almeida.marketing

echo "=== Testando configuração do Nginx ==="
nginx -t

echo "=== Recarregando Nginx ==="
systemctl reload nginx

echo "=== Obtendo Certificado SSL com Certbot ==="
certbot --nginx -d deliciasdaquiteira.almeida.marketing --non-interactive --agree-tos -m admin@almeida.marketing --redirect

echo "=== Testando Nginx pós-SSL ==="
nginx -t
systemctl reload nginx

echo "=== SSL instalado com sucesso para deliciasdaquiteira.almeida.marketing ==="
