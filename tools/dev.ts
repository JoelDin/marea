import { spawn } from 'node:child_process';

/** Runs the API server (restarting on change) and Vite side by side; stopping one stops both. */
const children = [
  spawn(process.execPath, ['--watch', 'apps/server/src/main.ts'], { stdio: 'inherit' }),
  spawn('npm', ['run', 'dev', '-w', '@marea/web'], { stdio: 'inherit', shell: process.platform === 'win32' }),
];
let stopping = false;
function stop(code: number) {
  if (stopping) return;
  stopping = true;
  for (const c of children) c.kill();
  process.exitCode = code;
}
for (const c of children) c.on('exit', (code) => stop(code ?? 0));
for (const s of ['SIGINT', 'SIGTERM'] as const) process.once(s, () => stop(0));
