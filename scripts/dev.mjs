// Starts the hotel's server and the Vite dev server together. Ctrl+C stops both.
import { spawn } from 'node:child_process';

const run = (cmd, args) => spawn(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' });
const server = run('node', ['server/index.mjs']);
const web = run('npx', ['vite']);
const stop = () => {
  server.kill();
  web.kill();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
server.on('exit', (c) => c && console.error(`server exited with ${c}`));
