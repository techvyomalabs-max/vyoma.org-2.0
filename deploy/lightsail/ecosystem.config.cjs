// PM2 process definitions for the Lightsail host (deploy/lightsail/README.md).
//
// Server layout this file assumes (created by setup-server.sh / deploy.sh):
//   ~/vyoma/current            -> symlink to ~/vyoma/releases/<release>
//   ~/vyoma/releases/<release> -> one extracted git commit, with
//                                 Backend/.env and Frontend/.env.production
//                                 symlinked from ~/vyoma/shared/
//
// Paths are resolved through the `current` symlink with realpathSync AT LOAD
// TIME. This matters for the Backend: src/server.js only calls main() when
//   import.meta.url === pathToFileURL(process.argv[1]).href
// Node resolves the main module's symlinks for import.meta.url, so argv[1]
// must be the real (non-symlinked) absolute path -- and PM2's default "fork"
// wrapper would replace argv[1] with its own container script, so the
// Backend is started with interpreter 'none' (PM2 runs the node binary
// directly). Without both, PM2 would report the app "online" while the
// server never actually listens.
//
// deploy.sh deletes and re-starts these apps on every release switch, so
// each start re-reads this file and picks up the new real paths.

const fs = require('node:fs');
const path = require('node:path');

const VYOMA_HOME = process.env.VYOMA_HOME || path.join(require('node:os').homedir(), 'vyoma');
const releaseDir = fs.realpathSync(path.join(VYOMA_HOME, 'current'));
const backendDir = path.join(releaseDir, 'Backend');
const frontendDir = path.join(releaseDir, 'Frontend');

module.exports = {
  apps: [
    {
      name: 'vyoma-backend',
      cwd: backendDir, // dotenv reads Backend/.env from the working directory
      script: process.execPath, // the node binary itself
      args: [path.join(backendDir, 'src', 'server.js')],
      interpreter: 'none',
      exec_mode: 'fork',
      instances: 1,
      autorestart: true,
      max_restarts: 10,
      min_uptime: '10s',
      restart_delay: 3000,
      kill_timeout: 15000, // room for the graceful shutdown in src/server.js
      max_memory_restart: '900M',
      time: true,
      env: {
        // PORT, NODE_ENV and everything else come from Backend/.env.
      },
    },
    {
      name: 'vyoma-frontend',
      cwd: frontendDir, // `next start` reads Frontend/.env.production from here
      script: path.join(frontendDir, 'node_modules', 'next', 'dist', 'bin', 'next'),
      // Bound to localhost only: the public reaches it through nginx.
      args: ['start', '-p', '3000', '-H', '127.0.0.1'],
      exec_mode: 'fork',
      instances: 1,
      autorestart: true,
      max_restarts: 10,
      min_uptime: '10s',
      restart_delay: 3000,
      kill_timeout: 10000,
      max_memory_restart: '700M',
      time: true,
      env: {
        NODE_ENV: 'production',
      },
    },
  ],
};
