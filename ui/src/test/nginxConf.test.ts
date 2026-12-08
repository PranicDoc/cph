import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

// Browsers refuse a module worker that is not served as JavaScript, and the nginx image's
// mime.types has no entry for .mjs (the pdf.js worker), so nginx.conf has to supply it.
const conf = readFileSync(path.resolve(__dirname, "../../nginx.conf"), "utf8").replace(/#.*$/gm, "");

/** Body of the first `location <matcher> { ... }` block, including any nested blocks. */
function locationBody(source: string, matcher: string): string {
  const start = source.indexOf(`location ${matcher} {`);
  if (start < 0) return "";
  const open = source.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === "{") depth++;
    if (source[i] === "}" && --depth === 0) return source.slice(open + 1, i);
  }
  return "";
}

describe("nginx.conf", () => {
  const assets = locationBody(conf, "^~ /assets/");
  const mjs = locationBody(assets, "~ \\.mjs$");

  it("serves hashed .mjs assets as JavaScript", () => {
    // The empty types block drops the inherited map, so default_type decides.
    expect(mjs).toMatch(/types\s*\{\s*\}/);
    expect(mjs).toMatch(/default_type\s+text\/javascript;/);
    expect(mjs).toMatch(/try_files\s+\$uri\s+=404;/);
  });

  it("keeps the immutable cache header on .mjs assets", () => {
    expect(assets).toContain('add_header Cache-Control "public, max-age=31536000, immutable";');
    // nginx inherits add_header only while the nested block declares none of its own.
    expect(mjs).not.toBe("");
    expect(mjs).not.toContain("add_header");
  });

  it("compresses the type it serves .mjs as", () => {
    expect(conf).toMatch(/gzip_types[^;]*\stext\/javascript[\s;]/);
  });
});
