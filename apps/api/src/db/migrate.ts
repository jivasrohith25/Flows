import { migrate } from "drizzle-orm/postgres-js/migrator";
import { db, closeConnection } from "./index.js";
import { logger } from "../lib/logger.js";

async function runMigrations() {
  logger.info("Starting database migration...");

  try {
    // Drizzle reads migration files from the drizzle/ folder
    await migrate(db, { migrationsFolder: "./drizzle" });
    logger.info("Migration completed successfully");
  } catch (error) {
    logger.fatal({ err: error }, "Migration failed");
    process.exit(1);
  } finally {
    await closeConnection();
  }
}

void runMigrations();
