export interface Config {
  port: number;
  mongoUrl: string;
  jwtSecret: string;
  jwtTtl: string;
  corsOrigin: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const jwtSecret = env.JWT_SECRET ?? '';
  if (env.NODE_ENV === 'production' && jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters in production');
  }
  return {
    port: Number(env.PORT ?? 4000),
    mongoUrl: env.MONGO_URL ?? 'mongodb://localhost:27017/chirp',
    jwtSecret: jwtSecret || 'dev-only-secret-change-me-dev-only-secret',
    jwtTtl: env.JWT_TTL ?? '7d',
    corsOrigin: env.CORS_ORIGIN ?? 'http://localhost:5173',
  };
}
