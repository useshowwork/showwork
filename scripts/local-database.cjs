// Migrations and seeds always target the private Unix socket.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const home = path.join(
  require("node:os").homedir(),
  ".local/share/showwork-dev",
);
const data = path.join(home, "data");
// Only select the second private socket database by explicit local opt-in.
const workspace = fs.existsSync(path.join(home, "showwork_workspace.active"));
const database = workspace ? "showwork_workspace" : "showwork_development";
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
    if (workspace) throw Error("Missing local workspace database marker");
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
const shared =
  fs.existsSync(path.join(home, "shared-data.active")) &&
  !process.argv.includes("--isolated");
if (require.main === module) {
  const action = process.argv[2];
  if (action !== "dev" || !shared) ensureLocal();
  if (action === "migrate")
    execFileSync("node_modules/.bin/prisma", ["migrate", "deploy"], {
      env,
      stdio: "inherit",
    });
  else if (action === "dev") {
    startDev(process.argv.slice(3).filter((a) => a !== "--isolated")).catch(
      (error) => {
        console.error(error.message);
        process.exitCode = 1;
      },
    );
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
// Only reuse a listener if it belongs to this checkout's Next development server.
function localServer(port) {
  const read = (cmd, ...args) =>
    execFileSync(cmd, args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  try {
    // Next binds to IPv4 in shared mode. Another project may own ::1.
    const pid = read("lsof", "-nP", "-tiTCP@127.0.0.1:" + port, "-sTCP:LISTEN");
    if (!/^\d+$/.test(pid)) return;
    const cwd = read("lsof", "-a", "-p", pid, "-d", "cwd", "-Fn");
    if (!cwd.split("\n").includes("n" + process.cwd())) return;
    const command = read("ps", "-p", pid, "-o", "command=");
    if (!command.startsWith("next-server")) return;
    const parent = read("ps", "-p", pid, "-o", "ppid=");
    if (
      /node_modules\/\.bin\/next dev(?: |$)/.test(
        read("ps", "-p", parent, "-o", "command="),
      )
    )
      return "dev";
  } catch {
    // Unknown listeners must never be advertised as a development server.
  }
}

async function startDev(args) {
  const i = args.findIndex((arg) => arg === "--port" || arg === "-p");
  const port = shared
    ? 3000
    : Number(
        i >= 0
          ? args[i + 1]
          : (args.find((arg) => arg.startsWith("--port="))?.slice(7) ??
              (env.PORT || 3002)),
      );
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error("Choose a development port between 1 and 65535.");
  if (shared) {
    if (args.length)
      throw Error(
        "Shared data mode uses npm run dev without flags on localhost:3000.",
      );
    args = ["--hostname", "127.0.0.1", "--port", "3000"];
    console.log(
      "LOCAL CODE • LIVE DATA — READ ONLY. No migrations or workers.",
    );
  } else if (port === 3000) throw Error("Use 3002 for isolated development.");
  const listeners = await Promise.all(
    ["127.0.0.1", "::1"].map((host) => listening(host, port)),
  );
  if (listeners[0] || (!shared && listeners[1])) {
    const kind = listeners[0] && localServer(port);
    if (kind === "dev") {
      console.log(
        "Showwork development is already running. Open http://127.0.0.1:" +
          port,
      );
      return;
    }
    if (shared)
      throw Error(
        "Another process is using 127.0.0.1:3000. Stop that server before starting Showwork in live data mode.",
      );
    throw Error(
      "Port " +
        port +
        " is occupied. Choose a free port with npm run dev -- --port <number>.",
    );
  }
  const dist =
    env.SHOWWORK_DEV_DIST_DIR ||
    (port === 3000 ? ".next-dev" : ".next-dev-" + port);
  execFileSync("node_modules/.bin/prisma", ["generate"], {
    env,
    stdio: "inherit",
  });
  const runtime = {};
  if (shared) {
    const config = require("dotenv").parse(
      fs.readFileSync(".env.netlify.production"),
    );
    if (!config.DATABASE_URL)
      throw Error("Missing shared database configuration");
    const owner = JSON.parse(
      fs.readFileSync(path.join(home, "channel-preview.json"), "utf8"),
    );
    if (!owner.owner || !owner.email) throw Error("Missing preview account");
    runtime.SHOWWORK_PREVIEW_OWNER = owner.owner;
    runtime.SHOWWORK_PREVIEW_EMAIL = owner.email;
    runtime.SHOWWORK_READ_ONLY = "true";
    runtime.SHOWWORK_SHARED_DATA_URL = config.DATABASE_URL;
    runtime.JWT_SECRET = require("node:crypto").randomBytes(48).toString("hex");
    runtime.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
    for (const k of Object.keys(local))
      runtime[k] = "postgresql://localhost:1/disabled";
  }
  execFileSync("node_modules/.bin/next", ["dev", ...args], {
    env: {
      ...env,
      ...runtime,
      PORT: String(port),
      SHOWWORK_DEV_DIST_DIR: dist,
      NODE_OPTIONS: "--no-experimental-webstorage",
    },
    stdio: "inherit",
  });
}
