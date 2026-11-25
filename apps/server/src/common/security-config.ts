export function requiredSecret(
  name: 'JWT_SECRET' | 'SESSION_SECRET',
  env: NodeJS.ProcessEnv = process.env,
): string {
  const secret = env[name];
  if (!secret?.trim()) throw new Error(`${name} must be configured`);
  if (env.NODE_ENV === 'production' && secret.length < 32) {
    throw new Error(
      `${name} must contain at least 32 characters in production`,
    );
  }
  return secret;
}

export function readSecurityConfig(env: NodeJS.ProcessEnv = process.env) {
  const jwtSecret = requiredSecret('JWT_SECRET', env);
  const sessionSecret = requiredSecret('SESSION_SECRET', env);
  const redisUrl = env.REDIS_URL?.trim() || undefined;
  if (env.NODE_ENV === 'production' && !redisUrl) {
    throw new Error('REDIS_URL must be configured in production');
  }
  return { jwtSecret, sessionSecret, redisUrl };
}
