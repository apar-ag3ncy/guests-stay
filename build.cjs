const fs = require("node:fs");
const read = path => fs.readFileSync(path, "utf8");
const pieces = {
  styles: "src/style.css",
  icons: "src/icons.svg",
  luggage: "src/luggage.svg",
  library: "node_modules/fflate/umd/index.js",
  license: "node_modules/fflate/LICENSE",
  inventory: "src/plan.js",
  workbook: "src/workbook.js",
  editor: "src/editor.js",
  app: "src/app.js"
};
const html = read("src/frame.html").replace(/\{\{(\w+)\}\}/g, (_, key) => read(pieces[key]));
fs.writeFileSync("index.html", html);
