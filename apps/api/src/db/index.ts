import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { config } from "../lib/config.js";
import { logger } from "../lib/logger.js";
import * as schema from "./schema.js";

const queryClient = postgres(config.DATABASE_URL, {
  max: 10,
  idle_timeout: 20,
  connect_timeout: 10,
});

export const db = drizzle(queryClient, { schema });
export type DbClient = typeof db;

export async function testConnection(): Promise<boolean> {
  try {
    const result = await queryClient`SELECT 1 AS ok`;
    logger.info({ result: result[0]?.ok }, "Database connection OK");
    return true;
  } catch (error) {
    logger.fatal({ err: error }, "Database connection failed");
    return false;
  }
}

export async function closeConnection(): Promise<void> {
  await queryClient.end();
  logger.info("Database connection closed");
}
