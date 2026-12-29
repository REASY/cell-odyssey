// Read the report's inline and display TeX as a single batch.
const fs = require("node:fs");
const katex = require("katex");

const formulas = JSON.parse(fs.readFileSync(0, "utf8"));
const rendered = formulas.map(([tex, displayMode]) =>
  katex.renderToString(tex, { displayMode, output: "html" })
);
process.stdout.write(JSON.stringify(rendered));
