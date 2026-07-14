import test from "node:test";
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function readManifest(browserName) {
  return JSON.parse(
    await readFile(path.join(ROOT, "dist", browserName, "manifest.json"), "utf8"),
  );
}

function listZipEntries(buffer) {
  const entries = [];
  let offset = 0;
  while (offset <= buffer.length - 46) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) {
      offset += 1;
      continue;
    }

    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    entries.push(buffer.toString("utf8", offset + 46, offset + 46 + nameLength));
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

test("builds browser-specific manifests with minimal permissions", async () => {
  const chromeManifest = await readManifest("chrome");
  const firefoxManifest = await readManifest("firefox");

  assert.equal(chromeManifest.background.service_worker, "background.js");
  assert.equal(chromeManifest.background.scripts, undefined);
  assert.deepEqual(chromeManifest.permissions, [
    "tabs",
    "contextMenus",
    "clipboardWrite",
    "offscreen",
  ]);

  assert.deepEqual(firefoxManifest.background.scripts, ["background.js"]);
  assert.equal(firefoxManifest.background.service_worker, undefined);
  assert.deepEqual(firefoxManifest.permissions, ["tabs", "menus", "clipboardWrite"]);
  assert.deepEqual(
    firefoxManifest.browser_specific_settings.gecko.data_collection_permissions.required,
    ["none"],
  );
});

test("generates valid PNG icon headers at every declared size", async () => {
  const signature = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);

  for (const browserName of ["chrome", "firefox"]) {
    for (const size of [16, 32, 48, 128]) {
      const icon = await readFile(
        path.join(ROOT, "dist", browserName, "icons", `icon-${size}.png`),
      );
      assert.deepEqual(icon.subarray(0, 8), signature);
      assert.equal(icon.readUInt32BE(16), size);
      assert.equal(icon.readUInt32BE(20), size);
    }
  }
});
test("places manifest and browser-specific files at each ZIP root", async () => {
  for (const browserName of ["chrome", "firefox"]) {
    const archivePath = path.join(
      ROOT,
      "artifacts",
      `copy-selected-tabs-${browserName}-0.1.0.zip`,
    );
    assert.ok((await stat(archivePath)).size > 0);

    const entries = listZipEntries(await readFile(archivePath));
    assert.ok(entries.includes("manifest.json"));
    assert.ok(entries.includes("background.js"));
    assert.ok(entries.includes("core.js"));
    assert.ok(entries.includes("_locales/en/messages.json"));
    assert.ok(entries.includes("_locales/ja/messages.json"));
    assert.ok(entries.includes("icons/icon-128.png"));

    if (browserName === "chrome") {
      assert.ok(entries.includes("offscreen.html"));
      assert.ok(entries.includes("offscreen.js"));
    } else {
      assert.equal(entries.includes("offscreen.html"), false);
      assert.equal(entries.includes("offscreen.js"), false);
    }
  }
});
