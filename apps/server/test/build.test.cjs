const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

const serverDir = path.resolve(__dirname, '..');
const distDir = path.join(serverDir, 'dist');

test('production build has a main entry and excludes test files', () => {
  assert.ok(
    fs.existsSync(path.join(distDir, 'main.js')),
    'Run the server build first',
  );
  const files = fs.readdirSync(distDir, { recursive: true });
  assert.equal(
    files.some((file) => /(?:\.spec\.js|e2e-spec\.js|^test[\\/])/.test(file)),
    false,
  );
});

test('production dependencies load from CommonJS', () => {
  const result = spawnSync(
    process.execPath,
    [
      '-e',
      "require('./dist/common/captcha-store.js'); require('./dist/auth/security.module.js')",
    ],
    { cwd: serverDir, encoding: 'utf8', timeout: 45000 },
  );
  assert.equal(result.status, 0, result.error?.message || result.stderr);
});

test('compiled startup rejects a blank JWT secret before connecting to MySQL', () => {
  const result = spawnSync(process.execPath, ['dist/main.js'], {
    cwd: serverDir,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      JWT_SECRET: ' ',
      SESSION_SECRET: 's'.repeat(32),
      REDIS_URL: ' ',
      DB_HOST: '127.0.0.1',
      DB_PORT: '1',
    },
    encoding: 'utf8',
    timeout: 45000,
  });
  assert.equal(result.status, 1, result.error?.message || result.stderr);
  assert.ok(
    (result.stdout + result.stderr).includes('JWT_SECRET must be configured'),
  );
});
