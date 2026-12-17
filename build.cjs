const fs = require("node:fs");
const read = path => fs.readFileSync(path, "utf8");
const pieces = {
  styles: "src/style.css",
  icons: "src/icons.svg",
  logo: "src/mj.svg",
  library: "node_modules/fflate/umd/index.js",
  license: "node_modules/fflate/LICENSE",
  inventory: "src/plan.js",
  workbook: "src/workbook.js",
  editor: "src/editor.js",
  hotel: "src/hotel.js",
  touch: "src/touch.js",
  app: "src/app.js"
};
const html = read("src/frame.html").replace(/\{\{(\w+)\}\}/g, (_, key) =>
  key === "favicon" ? encodeURIComponent(read(pieces.logo)) : read(pieces[key]));
fs.writeFileSync("index.html", html);
