// Old local bookmarks should land on the same preview without forwarding credentials or writes.
const http = require("node:http");
function redirect(req, res) {
  if (!["GET", "HEAD"].includes(req.method) ||
      !["localhost:3001", "127.0.0.1:3001"].includes(req.headers.host) ||
      !/^\/(?:admin|login|dashboard)(?:[/?]|$)|^\/$/.test(req.url)) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(302, {
    Location: "http://localhost:3000" + req.url,
    "Cache-Control": "no-store",
  }).end();
}
if (require.main === module) http.createServer(redirect).listen(3001, "127.0.0.1");
module.exports = redirect;
