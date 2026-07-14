import {
  chooseContextMenuTabs,
  formatTabsAsMarkdown,
  prepareTabs,
} from "./core.js";

const api = globalThis.chrome;
const menus = api.menus ?? api.contextMenus;
const MENU_ID = "copy-selected-tabs-as-markdown";
const OFFSCREEN_PATH = "offscreen.html";
const SUCCESS_BADGE_DURATION_MS = 1800;
const ERROR_BADGE_DURATION_MS = 3000;

let badgeTimer;
let creatingOffscreenDocument;
let copyQueue = Promise.resolve();

function queryTabs(queryInfo) {
  return new Promise((resolve, reject) => {
    api.tabs.query(queryInfo, (tabs) => {
      const error = api.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
        return;
      }
      resolve(tabs);
    });
  });
}

function removeAllMenus() {
  return new Promise((resolve, reject) => {
    menus.removeAll(() => {
      const error = api.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
        return;
      }
      resolve();
    });
  });
}

async function installContextMenu() {
  await removeAllMenus();
  menus.create(
    {
      id: MENU_ID,
      title: api.i18n.getMessage("menuCopySelectedTabs"),
      contexts: ["tab"],
    },
    () => {
      // Accessing lastError prevents an unchecked runtime warning.
      const error = api.runtime.lastError;
      if (error) {
        console.error("Could not create the tab context menu:", error.message);
      }
    },
  );
}

async function queryHighlightedTabs(windowId) {
  const highlightedTabs = await queryTabs({
    highlighted: true,
    windowId,
  });

  if (highlightedTabs.length > 0) {
    return highlightedTabs;
  }

  return queryTabs({ active: true, windowId });
}

async function hasOffscreenDocument() {
  const offscreenUrl = api.runtime.getURL(OFFSCREEN_PATH);

  if (typeof api.runtime.getContexts === "function") {
    const contexts = await api.runtime.getContexts({
      contextTypes: ["OFFSCREEN_DOCUMENT"],
      documentUrls: [offscreenUrl],
    });
    return contexts.length > 0;
  }

  if (typeof globalThis.clients?.matchAll === "function") {
    const clients = await globalThis.clients.matchAll();
    return clients.some((client) => client.url === offscreenUrl);
  }

  return false;
}

async function ensureOffscreenDocument() {
  if (await hasOffscreenDocument()) {
    return;
  }

  if (!creatingOffscreenDocument) {
    creatingOffscreenDocument = api.offscreen
      .createDocument({
        url: OFFSCREEN_PATH,
        reasons: ["CLIPBOARD"],
        justification: "Copy selected tab links to the clipboard.",
      })
      .finally(() => {
        creatingOffscreenDocument = undefined;
      });
  }

  await creatingOffscreenDocument;
}

async function copyWithOffscreenDocument(text) {
  await ensureOffscreenDocument();

  try {
    const response = await api.runtime.sendMessage({
      target: "offscreen",
      type: "copy-text",
      text,
    });

    if (!response?.ok) {
      throw new Error(response?.error ?? "The offscreen copy operation failed.");
    }
  } finally {
    await api.offscreen.closeDocument().catch(() => undefined);
  }
}

async function writeToClipboard(text) {
  if (api.offscreen?.createDocument) {
    await copyWithOffscreenDocument(text);
    return;
  }

  if (!globalThis.navigator?.clipboard?.writeText) {
    throw new Error("The Clipboard API is unavailable in this browser context.");
  }

  await globalThis.navigator.clipboard.writeText(text);
}

function setActionState({ text, color, title, duration }) {
  clearTimeout(badgeTimer);
  api.action.setBadgeBackgroundColor({ color });
  api.action.setBadgeText({ text });
  api.action.setTitle({ title });

  badgeTimer = setTimeout(() => {
    api.action.setBadgeText({ text: "" });
    api.action.setTitle({ title: api.i18n.getMessage("actionDefault") });
  }, duration);
}

function showSuccess(count) {
  setActionState({
    text: String(count),
    color: "#15803d",
    title: api.i18n.getMessage("copySuccess", String(count)),
    duration: SUCCESS_BADGE_DURATION_MS,
  });
}

function showFailure(error) {
  console.error("Could not copy selected tabs:", error);
  setActionState({
    text: "!",
    color: "#b91c1c",
    title: api.i18n.getMessage("copyFailure"),
    duration: ERROR_BADGE_DURATION_MS,
  });
}

async function performCopy({ windowId, clickedTab }) {
  const highlightedTabs = await queryHighlightedTabs(windowId);
  const targetTabs = clickedTab
    ? chooseContextMenuTabs(highlightedTabs, clickedTab)
    : highlightedTabs;
  const preparedTabs = prepareTabs(targetTabs);

  if (preparedTabs.length === 0) {
    throw new Error("No selected tab has a copyable URL.");
  }

  const text = formatTabsAsMarkdown(preparedTabs.map((entry) => entry.tab));
  await writeToClipboard(text);
  showSuccess(preparedTabs.length);
}

function enqueueCopy(request) {
  copyQueue = copyQueue
    .catch(() => undefined)
    .then(() => performCopy(request))
    .catch(showFailure);
}

api.runtime.onInstalled.addListener(() => {
  installContextMenu().catch(showFailure);
});

menus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU_ID || !tab) {
    return;
  }

  enqueueCopy({ windowId: tab.windowId, clickedTab: tab });
});

api.action.onClicked.addListener((tab) => {
  enqueueCopy({ windowId: tab.windowId });
});
