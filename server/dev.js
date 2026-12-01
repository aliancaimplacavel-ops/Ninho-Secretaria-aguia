import { spawn } from "node:child_process";

const children = [
  spawn(process.execPath, ["server/index.js"], {
    env: { ...process.env, NINHO_DEV_API: "1", NINHO_DEV_API_PORT: "3001" },
    stdio: "inherit",
  }),
  spawn(
    process.execPath,
    [
      "node_modules/vite/bin/vite.js",
      "--host",
      "0.0.0.0",
      "--port",
      "3000",
      "--strictPort",
    ],
    {
      env: process.env,
      stdio: "inherit",
    },
  ),
];

let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (!child.killed) child.kill("SIGTERM");
  process.exitCode = code;
}
for (const child of children) {
  child.on("exit", (code) => stop(code || 0));
  child.on("error", (error) => {
    console.error(error);
    stop(1);
  });
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
