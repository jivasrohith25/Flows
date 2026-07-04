import { defineConfig } from "drizzle-kit";
import dotenv from "dotenv";
dotenv.config({ path: "../../.env" });

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgresql://flows:flows_dev@localhost:5432/flows",
  },
  verbose: true,
  strict: true,
});
