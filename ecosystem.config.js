const fs = require('fs')
const path = require('path')

const appDir = __dirname

// Override local opcional por instância (ignorado pelo git: ecosystem.local.js)
let localOverrides = {}
const localConfigPath = path.join(appDir, 'ecosystem.local.js')
if (fs.existsSync(localConfigPath)) {
  localOverrides = require(localConfigPath)
}

function readEnvValue(key) {
  try {
    const envPath = path.join(appDir, '.env')
    if (!fs.existsSync(envPath)) return undefined
    const content = fs.readFileSync(envPath, 'utf8')
    const match = content.match(new RegExp(`^\\s*${key}\\s*=\\s*(.+?)\\s*$`, 'm'))
    if (!match) return undefined
    return match[1].replace(/^["']|["']$/g, '').trim()
  } catch {
    return undefined
  }
}

const appName =
  localOverrides.name ||
  process.env.PM2_APP_NAME ||
  readEnvValue('PM2_APP_NAME') ||
  path.basename(appDir)

const port = Number(
  localOverrides.port ||
  process.env.PORT ||
  readEnvValue('PORT') ||
  3000
)

module.exports = {
  apps: [{
    name: appName,
    script: 'node_modules/.bin/next',
    args: `start -p ${port}`,
    cwd: appDir,
    env: {
      NODE_ENV: 'production',
      PORT: port,
      ...(localOverrides.env || {}),
    },
    instances: localOverrides.instances ?? 1,
    autorestart: true,
    watch: false,
    max_memory_restart: localOverrides.max_memory_restart || '768M',
    error_file: path.join(appDir, 'logs', 'error.log'),
    out_file: path.join(appDir, 'logs', 'out.log'),
    merge_logs: true,
    time: true,
  }],
}
