module.exports = {
  apps: [{
    name: 'alldelivery',
    script: 'node_modules/.bin/next',
    args: 'start -p 3002',
    cwd: '/var/www/alldelivery',
    env: {
      NODE_ENV: 'production',
      PORT: 3002
    },
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '768M',
    error_file: '/var/www/alldelivery/logs/error.log',
    out_file: '/var/www/alldelivery/logs/out.log',
    merge_logs: true,
    time: true
  }]
}
