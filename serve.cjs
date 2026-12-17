const http = require("node:http");
const fs = require("node:fs");
const port = Number(process.env.PORT || 4173);
http.createServer((req, res) => {
  if (!["/", "/index.html"].includes(req.url.split("?")[0])) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
  fs.createReadStream(__dirname + "/index.html").pipe(res);
}).listen(port, "127.0.0.1", () => console.log("Room planner at http://127.0.0.1:" + port));
