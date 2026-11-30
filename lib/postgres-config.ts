import type { PoolConfig } from "pg";

/**
 * Neon and Supabase connection strings include `sslmode=require`.
 * node-postgres treats that mode as "verify the certificate", and Node often
 * rejects their certificate chain. Strip `sslmode` and turn TLS on ourselves
 * for any host that is not this machine.
 *
 * Set DATABASE_SSL_REJECT_UNAUTHORIZED=true only if the database certificate
 * is signed by a public CA that this Node build trusts.
 */
export function postgresPoolConfig(connectionString: string): PoolConfig {
  const url = new URL(connectionString);
  const sslmode = url.searchParams.get("sslmode");
  url.searchParams.delete("sslmode");
  const host = url.hostname;
  const local = host === "localhost" || host === "127.0.0.1" || host === "::1";
  const config: PoolConfig = {
    connectionString: url.toString(),
    max: 3,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 15_000,
  };
  if (!local && sslmode !== "disable") {
    config.ssl = {
      rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED === "true",
    };
  }
  return config;
}

export function databaseHost(connectionString: string) {
  try {
    return new URL(connectionString).host;
  } catch {
    return "database";
  }
}
