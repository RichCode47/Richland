import "dotenv/config";
import { defineConfig } from "prisma/config";

const localSchemaUrl = "postgresql://kpou_app:change-me@127.0.0.1:5433/kpou_dev?schema=public";

export default defineConfig({
  schema: "backend/prisma/schema.prisma",
  migrations: {
    path: "backend/prisma/migrations",
  },
  datasource: {
    url: process.env.DATABASE_URL || localSchemaUrl,
  },
});
