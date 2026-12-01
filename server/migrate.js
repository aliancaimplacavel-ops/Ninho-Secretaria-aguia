import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { pool } from "./db.js";

const migrationsDir = fileURLToPath(new URL("../migrations/", import.meta.url));

export async function runMigrations() {
  const connection = await pool.getConnection();
  try {
    await connection.query("SELECT GET_LOCK('ninho_schema_migrations', 20)");
    await connection.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(128) NOT NULL PRIMARY KEY,
      applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    const [applied] = await connection.query(
      "SELECT version FROM schema_migrations",
    );
    const known = new Set(applied.map((row) => row.version));
    const migration = "001_initial.sql";
    if (!known.has(migration)) {
      const sql = await readFile(path.join(migrationsDir, migration), "utf8");
      for (const statement of sql
        .split(";")
        .map((part) => part.trim())
        .filter(Boolean)) {
        await connection.query(statement);
      }
      await connection.execute(
        "INSERT INTO schema_migrations (version) VALUES (?)",
        [migration],
      );
    }
  } finally {
    try {
      await connection.query("SELECT RELEASE_LOCK('ninho_schema_migrations')");
    } finally {
      connection.release();
    }
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  runMigrations()
    .then(async () => {
      console.log("Migrações concluídas.");
      await pool.end();
    })
    .catch(async (error) => {
      console.error("Falha ao aplicar migrações:", error);
      await pool.end();
      process.exitCode = 1;
    });
}
