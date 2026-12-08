// Ortam değişkenleri. Eksik zorunlu değer varsa uygulama başlamaz.
function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} ortam değişkeni tanımlı değil`);
  return v;
}

export const config = {
  get port() { return Number(process.env.API_PORT ?? 4000); },
  get jwtSecret() { return required('JWT_SECRET'); },
  get encryptionKey() { return required('ENCRYPTION_KEY'); },
  get redisUrl() { return process.env.REDIS_URL ?? 'redis://localhost:6379'; },
  get corsOrigin() { return process.env.CONTROL_ORIGIN ?? 'http://localhost:3000'; },
  get cookieSecure() { return process.env.NODE_ENV === 'production'; },
  get appEnv() { return process.env.APP_ENV ?? 'development'; },
};
