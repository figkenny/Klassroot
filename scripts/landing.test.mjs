import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

test("landing page links work without JavaScript", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /href="https:\/\/klassroot\.klassroot\.workers\.dev\/register">Sign up free<\/a>/);
  assert.match(html, /href="https:\/\/klassroot\.klassroot\.workers\.dev\/login">Log in<\/a>/);
});

test("older landing page redirects to the same app as its button", () => {
  const html = readFileSync(new URL("../docs/index.html", import.meta.url), "utf8");
  const href = html.match(/id="open" href="([^"]+)"/)?.[1];
  assert.equal(href, "https://klassroot.klassroot.workers.dev/");
  const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);
  let tick;
  const location = { href: "" };
  const elements = {
    open: { href },
    n: { textContent: "" },
    stop: { addEventListener() {} },
  };
  runInNewContext(script, {
    document: { getElementById: (id) => elements[id] },
    location,
    setInterval: (fn) => { tick = fn; return 1; },
    clearInterval() {},
  });
  for (let i = 0; i < 5; i++) tick();
  assert.equal(location.href, href);
});
