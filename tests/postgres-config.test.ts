import assert from "node:assert/strict";
import test from "node:test";
import { postgresPoolConfig } from "../lib/postgres-config.ts";

test("Neon and Supabase URLs turn on TLS without verifying the chain", () => {
  for (const connectionString of [
    "postgresql://user:secret@ep-cool.us-east-2.aws.neon.tech/neondb?sslmode=require",
    "postgresql://postgres:secret@db.example.supabase.co:5432/postgres?sslmode=require",
  ]) {
    const config = postgresPoolConfig(connectionString);
    assert.equal(config.ssl && typeof config.ssl === "object" && config.ssl.rejectUnauthorized, false);
    assert.equal(String(config.connectionString).includes("sslmode"), false);
    assert.match(String(config.connectionString), /^postgresql:\/\//);
  }
});

test("a local database does not require TLS", () => {
  const config = postgresPoolConfig("postgresql://thunderquiz:thunderquiz@127.0.0.1:5432/thunderquiz");
  assert.equal(config.ssl, undefined);
});
