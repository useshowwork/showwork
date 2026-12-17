// The development server and migrations share this private Unix socket. No TCP fallback.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const home = path.join(
  require("node:os").homedir(),
  ".local/share/showwork-dev",
);
const data = path.join(home, "data");
const database = "showwork_development";
const url =
  "postgresql://showwork_dev@localhost:55439/" +
  database +
  "?host=" +
  encodeURIComponent(home);
const local = {
  DATABASE_URL: url,
  DIRECT_URL: url,
  PUBLISHING_DATABASE_URL: url,
};
const env = {
  ...process.env,
  ...local,
  SHADOW_DATABASE_URL: "postgresql://localhost:1/disabled",
};
function ensureLocal() {
  for (const k of Object.keys(local))
    if (process.env[k] && process.env[k] !== url)
      throw Error(
        "Refusing inherited " + k + " outside the development cluster",
      );
  const bin =
    process.env.SHOWWORK_PG_BIN ||
    (fs.existsSync(path.join(home, "pg17/bin/postgres"))
      ? path.join(home, "pg17/bin")
      : "");
  const run = (cmd, args) =>
    execFileSync(path.join(bin, cmd), args, { env, stdio: "inherit" });
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  const st = fs.lstatSync(home);
  if (!st.isDirectory() || st.uid !== process.getuid() || st.mode & 0o077)
    throw Error("Unsafe development directory");
  if (!fs.existsSync(path.join(data, "PG_VERSION")))
    run("initdb", [
      "-D",
      data,
      "-U",
      "showwork_dev",
      "--auth-local=trust",
      "--auth-host=reject",
      "--no-locale",
      "-E",
      "UTF8",
    ]);
  if (!fs.existsSync(path.join(home, ".s.PGSQL.55439")))
    run("pg_ctl", [
      "-D",
      data,
      "-l",
      path.join(home, "server.log"),
      "-o",
      `-h '' -k ${home} -p 55439`,
      "-w",
      "start",
    ]);
  if (!fs.existsSync(path.join(home, database + ".created"))) {
    run("createdb", [
      "-U",
      "showwork_dev",
      "-h",
      home,
      "-p",
      "55439",
      database,
    ]);
    fs.writeFileSync(path.join(home, database + ".created"), database);
  }
}
if (require.main === module) {
  ensureLocal();
  const action = process.argv[2];
  if (action === "migrate")
    execFileSync("node_modules/.bin/prisma", ["migrate", "deploy"], {
      env,
      stdio: "inherit",
    });
  else if (action === "dev") {
    startDev(process.argv.slice(3)).catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
  } else if (action !== "start") throw Error("Use dev, start or migrate");
}
module.exports = { local };

// A wildcard listener and an IPv6 localhost listener can coexist on macOS.
// Check both loopbacks before Next can clear another server's generated files.
function listening(host, port) {
  return new Promise((resolve, reject) => {
    const socket = require("node:net").connect({ host, port });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", (error) => {
      if (
        [
          "ECONNREFUSED",
          "EADDRNOTAVAIL",
          "EAFNOSUPPORT",
          "ENETUNREACH",
        ].includes(error.code)
      )
        resolve(false);
      else reject(error);
    });
  });
}
async function startDev(args) {
  const i = args.findIndex((arg) => arg === "--port" || arg === "-p");
  const port = Number(
    i >= 0
      ? args[i + 1]
      : (args.find((arg) => arg.startsWith("--port="))?.slice(7) ??
          (env.PORT || 3000)),
  );
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error("Choose a development port between 1 and 65535.");
  const listeners = await Promise.all(
    ["127.0.0.1", "::1"].map((host) => listening(host, port)),
  );
  if (listeners.some(Boolean))
    throw Error(
      "Port " +
        port +
        " is already in use. Use the running server or choose a different port with npm run dev -- --port " +
        (port === 65535 ? 3000 : port + 1),
    );
  const dist =
    env.SHOWWORK_DEV_DIST_DIR ||
    (port === 3000 ? ".next-dev" : ".next-dev-" + port);
  execFileSync("node_modules/.bin/prisma", ["generate"], {
    env,
    stdio: "inherit",
  });
  execFileSync("node_modules/.bin/next", ["dev", ...args], {
    env: {
      ...env,
      PORT: String(port),
      SHOWWORK_DEV_DIST_DIR: dist,
      NODE_OPTIONS: "--no-experimental-webstorage",
    },
    stdio: "inherit",
  });
}
