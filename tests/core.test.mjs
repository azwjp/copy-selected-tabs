import test from "node:test";
import assert from "node:assert/strict";

import {
  chooseContextMenuTabs,
  escapeMarkdownDestination,
  escapeMarkdownTitle,
  formatTabsAsMarkdown,
  getTabUrl,
  prepareTabs,
  tabToMarkdown,
} from "../src/core.js";

test("uses url before pendingUrl", () => {
  assert.equal(
    getTabUrl({ url: "https://current.example", pendingUrl: "https://pending.example" }),
    "https://current.example",
  );
  assert.equal(
    getTabUrl({ pendingUrl: "https://pending.example" }),
    "https://pending.example",
  );
  assert.equal(getTabUrl({}), null);
});

test("escapes Markdown title and destination characters", () => {
  assert.equal(escapeMarkdownTitle("A [B] \\ C\nD"), "A \\[B\\] \\\\ C D");
  assert.equal(
    escapeMarkdownDestination("https://example.com/a_(b) c"),
    "https://example.com/a_\\(b\\)%20c",
  );
});

test("formats a tab as a Markdown link and falls back to its URL as title", () => {
  assert.equal(
    tabToMarkdown({ title: "Example", url: "https://example.com" }),
    "[Example](https://example.com)",
  );
  assert.equal(
    tabToMarkdown({ title: "  ", url: "https://example.com" }),
    "[https://example.com](https://example.com)",
  );
  assert.equal(tabToMarkdown({ title: "No URL" }), null);
});

test("sorts tabs by visual index, preserves duplicates, and omits missing URLs", () => {
  const tabs = [
    { id: 3, index: 3, title: "Duplicate", url: "https://same.example" },
    { id: 1, index: 1, title: "First", url: "https://first.example" },
    { id: 2, index: 2, title: "Missing" },
    { id: 4, index: 4, title: "Duplicate", url: "https://same.example" },
  ];

  assert.deepEqual(
    prepareTabs(tabs).map((entry) => entry.tab.id),
    [1, 3, 4],
  );
  assert.equal(
    formatTabsAsMarkdown(tabs),
    [
      "[First](https://first.example)",
      "[Duplicate](https://same.example)",
      "[Duplicate](https://same.example)",
    ].join("\n"),
  );
  assert.equal(formatTabsAsMarkdown(tabs).endsWith("\n"), false);
});

test("uses the highlighted group only when the context-clicked tab belongs to it", () => {
  const highlighted = [
    { id: 1, index: 1 },
    { id: 2, index: 2 },
  ];
  assert.deepEqual(chooseContextMenuTabs(highlighted, { id: 2 }), highlighted);
  assert.deepEqual(chooseContextMenuTabs(highlighted, { id: 3 }), [{ id: 3 }]);
  assert.deepEqual(chooseContextMenuTabs(highlighted), highlighted);
});
