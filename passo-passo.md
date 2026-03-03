# AllDelivery - Passo a Passo para Deploy em Produção

> **URL final:** `ponto.almeida.marketing`  
> **VPS:** `212.85.1.187`  
> **Repositório:** `https://github.com/Serphits-code/alldelivery`

---

## 1. Configuração de DNS

> ⚠️ **CUIDADO:** O VPS já possui outros projetos rodando. NÃO altere registros A/CNAME existentes.

No painel de DNS do domínio `almeida.marketing`, adicione **apenas** o seguinte registro:

| Tipo | Nome/Host | Valor/Destino | TTL |
|------|-----------|---------------|-----|
| **A** | `ponto` | `212.85.1.187` | 3600 |

### Verificação

Após salvar, aguarde a propagação (pode levar até 24h, mas geralmente 5-30min):

```bash
# Testar se o DNS propagou
nslookup ponto.almeida.marketing
# ou
dig ponto.almeida.marketing +short
# Deve retornar: 212.85.1.187
```

---

## 2. Preparar o Repositório Git (local)

No seu computador local, na pasta do projeto:

```bash
cd C:\alldelivery

# Inicializar repositório git
git init

# Adicionar remote
git remote add origin https://github.com/Serphits-code/alldelivery.git

# Adicionar todos os arquivos (respeitando .gitignore)
git add .

# Primeiro commit
git commit -m "feat: initial commit - AllDelivery platform"

# Enviar para o GitHub
git branch -M main
git push -u origin main
```

---

## 3. Clonar no VPS

Conecte-se ao VPS via SSH:

```bash
ssh root@212.85.1.187
```

### 3.1 Criar diretório e clonar

```bash
# Clonar o repositório (escolha um local que não conflite com outros projetos)
cd /var/www
git clone https://github.com/Serphits-code/alldelivery.git
cd alldelivery
```

### 3.2 Instalar dependências

```bash
# Se tiver Node.js 18+ instalado
npm install

# Ou com bun (mais rápido)
# curl -fsSL https://bun.sh/install | bash
# bun install
```

### 3.3 Configurar o .env de produção

```bash
cp .env.example .env
nano .env
```

Preencha o `.env` com os valores de produção:

```env
# Database - use o PostgreSQL do VPS
DATABASE_URL="postgresql://postgres:SUA_SENHA_SEGURA@localhost:5432/alldelivery"

# NextAuth
NEXTAUTH_URL="https://ponto.almeida.marketing"
NEXTAUTH_SECRET="gere-uma-chave-segura-com-openssl-rand-base64-32"

# Evolution API (já rodando no VPS)
EVOLUTION_API_URL="http://localhost:8084"
EVOLUTION_API_KEY="woostore-whatsapp-key-2026"
WEBHOOK_URL="https://ponto.almeida.marketing/api/whatsapp/webhook"

# App Settings
NEXT_PUBLIC_APP_NAME="AllDelivery"
NEXT_PUBLIC_APP_URL="https://ponto.almeida.marketing"

# VROOM (se disponível no VPS)
VROOM_URL="http://localhost:5173"
```

> **Dica:** Gere um NEXTAUTH_SECRET seguro:
> ```bash
> openssl rand -base64 32
> ```

### 3.4 Configurar o banco de dados

```bash
# Criar o banco de dados (se ainda não existir)
sudo -u postgres psql -c "CREATE DATABASE alldelivery;"

# Gerar o Prisma Client
npx prisma generate

# Aplicar o schema no banco
npx prisma db push

# Popular com dados iniciais (seed)
npx prisma db seed
```

### 3.5 Build da aplicação

```bash
npm run build
```

---

## 4. Configurar PM2 (Process Manager)

PM2 mantém a aplicação rodando em background e reinicia automaticamente.

```bash
# Instalar PM2 (se ainda não tiver)
npm install -g pm2

# Iniciar a aplicação Next.js na porta 3001
# (usamos 3001 para não conflitar com outros projetos na 3000)
pm2 start npm --name "alldelivery" -- start -- -p 3001

# Salvar para restart automático
pm2 save

# Verificar status
pm2 status
pm2 logs alldelivery
```

> Se precisar restartar:
> ```bash
> pm2 restart alldelivery
> ```

---

## 5. Configurar NGINX (Reverse Proxy + SSL)

> ⚠️ **NÃO editar** os arquivos nginx existentes de outros projetos!

### 5.1 Criar arquivo de configuração

```bash
sudo nano /etc/nginx/sites-available/ponto.almeida.marketing
```

Cole o seguinte conteúdo:

```nginx
server {
    listen 80;
    server_name ponto.almeida.marketing;

    # Redirecionar HTTP para HTTPS (será ativado após certbot)
    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;

        # Timeout para uploads/downloads grandes (áudio, imagens)
        proxy_read_timeout 120s;
        proxy_send_timeout 120s;
        client_max_body_size 50M;
    }

    # Webhook - sem limite de timeout
    location /api/whatsapp/webhook {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 300s;
    }
}
```

### 5.2 Ativar o site

```bash
# Criar symlink
sudo ln -s /etc/nginx/sites-available/ponto.almeida.marketing /etc/nginx/sites-enabled/

# Testar configuração NGINX (NÃO reiniciar se der erro!)
sudo nginx -t

# Se OK, recarregar NGINX (reload, NÃO restart - para não derrubar outros sites)
sudo nginx -s reload
```

### 5.3 SSL com Certbot (Let's Encrypt)

```bash
# Instalar certbot se necessário
# sudo apt install certbot python3-certbot-nginx

# Gerar certificado SSL APENAS para o subdomínio novo
sudo certbot --nginx -d ponto.almeida.marketing

# Escolha redirecionar HTTP -> HTTPS quando perguntado (opção 2)
```

> O certbot modifica automaticamente o arquivo nginx para incluir SSL.  
> **Renovação automática** já está configurada via cron/systemd.

---

## 6. Configurar Webhook do Evolution API

Após tudo rodando, configure o webhook da instância WhatsApp para apontar ao novo domínio:

```bash
# Configurar webhook via API (execute no VPS)
curl -X POST "http://localhost:8084/webhook/set/alldelivery" \
  -H "apikey: woostore-whatsapp-key-2026" \
  -H "Content-Type: application/json" \
  -d '{
    "webhook": {
      "enabled": true,
      "url": "https://ponto.almeida.marketing/api/whatsapp/webhook",
      "webhookByEvents": false,
      "webhookBase64": true,
      "events": [
        "MESSAGES_UPSERT",
        "MESSAGES_UPDATE",
        "MESSAGES_DELETE",
        "SEND_MESSAGE",
        "CONNECTION_UPDATE",
        "QRCODE_UPDATED"
      ]
    }
  }'
```

---

## 7. Atualizar o Projeto (futuras atualizações)

### No computador local:

```bash
cd C:\alldelivery
git add .
git commit -m "descrição da alteração"
git push
```

### No VPS:

```bash
cd /var/www/alldelivery
git pull
npm install        # só se mudou dependências
npm run build
pm2 restart alldelivery
```

---

## 8. Checklist Final

- [ ] DNS `ponto.almeida.marketing` → `212.85.1.187` (registro A)
- [ ] Repositório no GitHub com código atualizado
- [ ] Projeto clonado no VPS em `/var/www/alldelivery`
- [ ] `.env` de produção configurado
- [ ] Banco PostgreSQL `alldelivery` criado e populado
- [ ] `npm run build` executado com sucesso
- [ ] PM2 rodando na porta 3001
- [ ] NGINX configurado como reverse proxy
- [ ] SSL (HTTPS) ativo via Certbot
- [ ] Webhook do Evolution API apontando para `https://ponto.almeida.marketing/api/whatsapp/webhook`
- [ ] Testar acesso: `https://ponto.almeida.marketing`

---

## Comandos Úteis

```bash
# Ver logs da aplicação
pm2 logs alldelivery

# Ver status
pm2 status

# Rebuild após mudanças
cd /var/www/alldelivery && git pull && npm run build && pm2 restart alldelivery

# Ver logs do nginx
sudo tail -f /var/log/nginx/error.log

# Testar nginx sem reiniciar
sudo nginx -t

# Verificar portas em uso
sudo ss -tlnp | grep -E "3001|8084|80|443"
```
