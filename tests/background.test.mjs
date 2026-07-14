import test from "node:test";
import assert from "node:assert/strict";

async function settle() {
  for (let index = 0; index < 12; index += 1) {
    await Promise.resolve();
  }
}

test("wires install, toolbar, context-menu, success, and failure behavior", async (t) => {
  const listeners = {};
  const createdMenus = [];
  const clipboardWrites = [];
  const badgeTexts = [];
  const actionTitles = [];
  const scheduledTimers = [];
  const loggedErrors = [];
  let highlightedTabs = [
    { id: 2, windowId: 7, index: 2, title: "Second", url: "https://second.example" },
    { id: 1, windowId: 7, index: 0, title: "First", url: "https://first.example" },
  ];

  const originalChromeDescriptor = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "navigator",
  );
  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  const originalConsoleError = console.error;

  const chromeMock = {
    tabs: {
      query(queryInfo, callback) {
        callback(
          queryInfo.highlighted
            ? highlightedTabs
            : highlightedTabs.filter((tab) => tab.active),
        );
      },
    },
    runtime: {
      lastError: null,
      onInstalled: {
        addListener(listener) {
          listeners.installed = listener;
        },
      },
    },
    menus: {
      removeAll(callback) {
        callback();
      },
      create(properties, callback) {
        createdMenus.push(properties);
        callback();
      },
      onClicked: {
        addListener(listener) {
          listeners.menuClicked = listener;
        },
      },
    },
    action: {
      onClicked: {
        addListener(listener) {
          listeners.actionClicked = listener;
        },
      },
      setBadgeBackgroundColor() {},
      setBadgeText({ text }) {
        badgeTexts.push(text);
      },
      setTitle({ title }) {
        actionTitles.push(title);
      },
    },
    i18n: {
      getMessage(key, substitution) {
        if (key === "menuCopySelectedTabs") {
          return "Copy selected tabs as Markdown";
        }
        if (key === "copySuccess") {
          return `${substitution} copied`;
        }
        if (key === "copyFailure") {
          return "Copy failed";
        }
        return "Copy selected tabs";
      },
    },
  };

  Object.defineProperty(globalThis, "chrome", {
    configurable: true,
    value: chromeMock,
  });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      clipboard: {
        async writeText(text) {
          clipboardWrites.push(text);
        },
      },
    },
  });
  globalThis.setTimeout = (callback, duration) => {
    scheduledTimers.push({ callback, duration });
    return scheduledTimers.length;
  };
  globalThis.clearTimeout = () => undefined;
  console.error = (...values) => {
    loggedErrors.push(values);
  };

  t.after(() => {
    if (originalChromeDescriptor) {
      Object.defineProperty(globalThis, "chrome", originalChromeDescriptor);
    } else {
      delete globalThis.chrome;
    }
    if (originalNavigatorDescriptor) {
      Object.defineProperty(globalThis, "navigator", originalNavigatorDescriptor);
    } else {
      delete globalThis.navigator;
    }
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
    console.error = originalConsoleError;
  });

  await import(`../src/background.js?test=${Date.now()}`);

  listeners.installed();
  await settle();
  assert.deepEqual(createdMenus, [
    {
      id: "copy-selected-tabs-as-markdown",
      title: "Copy selected tabs as Markdown",
      contexts: ["tab"],
    },
  ]);

  listeners.actionClicked({ windowId: 7 });
  await settle();
  assert.equal(
    clipboardWrites.at(-1),
    "[First](https://first.example)\n[Second](https://second.example)",
  );
  assert.equal(badgeTexts.at(-1), "2");
  assert.equal(actionTitles.at(-1), "2 copied");
  assert.equal(scheduledTimers.at(-1).duration, 1800);

  const unselectedTab = {
    id: 9,
    windowId: 7,
    index: 4,
    title: "Clicked",
    url: "https://clicked.example",
  };
  listeners.menuClicked(
    { menuItemId: "copy-selected-tabs-as-markdown" },
    unselectedTab,
  );
  await settle();
  assert.equal(
    clipboardWrites.at(-1),
    "[Clicked](https://clicked.example)",
  );
  assert.equal(badgeTexts.at(-1), "1");

  highlightedTabs = [{ id: 3, windowId: 7, index: 0, title: "No URL" }];
  listeners.actionClicked({ windowId: 7 });
  await settle();
  assert.equal(clipboardWrites.length, 2);
  assert.equal(badgeTexts.at(-1), "!");
  assert.equal(actionTitles.at(-1), "Copy failed");
  assert.equal(scheduledTimers.at(-1).duration, 3000);
  assert.equal(loggedErrors.length, 1);
});
