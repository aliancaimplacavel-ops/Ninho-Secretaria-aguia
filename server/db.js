import mysql from "mysql2/promise";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL não está disponível no ambiente do servidor.");
}

export const pool = mysql.createPool(process.env.DATABASE_URL, {
  waitForConnections: true,
  connectionLimit: 10,
  maxIdle: 5,
  idleTimeout: 240_000,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
  dateStrings: false,
  timezone: "Z",
});

export async function query(sql, values = []) {
  const [rows] = await pool.execute(sql, values);
  return rows;
}
