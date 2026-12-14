// PM2: pm2 start ecosystem.config.cjs && pm2 save
module.exports = {
  apps: [{
    name: 'goku-crm',
    script: 'server/index.js',
    node_args: '--disable-warning=ExperimentalWarning',
    cwd: __dirname,
    instances: 1,            // SQLite: chạy 1 tiến trình
    exec_mode: 'fork',
    max_memory_restart: '1G',     // V4.7: bộ đệm dữ liệu theo bản ghi (STATE_CACHE_MB, mặc định 160MB) cần thêm RAM
    env: { NODE_ENV: 'production' },
    out_file: './data/logs/out.log',
    error_file: './data/logs/error.log',
    time: true
  }]
};
