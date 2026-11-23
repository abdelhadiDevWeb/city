// Test-only configuration. Values are set only when missing, and nothing here connects anywhere:
// the unit tests exercise pure functions and middleware.
const defaults: Record<string, string> = {
  NODE_ENV: "test",
  MONGODB_URI: "mongodb://127.0.0.1:27017/city-test",
  JWT_ACCESS_SECRET: "test-access-secret-0123456789abcdef0123456789",
  COOKIE_SECRET: "test-cookie-secret-0123456789abcdef0123456789",
  CSRF_SECRET: "test-csrf-secret-0123456789abcdef01234567890",
  REDIS_ENABLED: "false",
};
for (const [key, value] of Object.entries(defaults)) {
  if (!process.env[key]) process.env[key] = value;
}
process.env.NODE_ENV = "test";
