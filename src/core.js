/**
 * Return a copyable URL for a browser tab.
 * pendingUrl is useful while a newly opened tab is still navigating.
 */
export function getTabUrl(tab) {
  if (typeof tab?.url === "string" && tab.url.length > 0) {
    return tab.url;
  }

  if (typeof tab?.pendingUrl === "string" && tab.pendingUrl.length > 0) {
    return tab.pendingUrl;
  }

  return null;
}

export function escapeMarkdownTitle(value) {
  return String(value)
    .replace(/[\r\n]+/gu, " ")
    .trim()
    .replace(/\\/gu, "\\\\")
    .replace(/\[/gu, "\\[")
    .replace(/\]/gu, "\\]");
}

export function escapeMarkdownDestination(value) {
  return String(value)
    .replace(/\s/gu, (character) => encodeURIComponent(character))
    .replace(/\\/gu, "\\\\")
    .replace(/\(/gu, "\\(")
    .replace(/\)/gu, "\\)");
}

export function tabToMarkdown(tab) {
  const url = getTabUrl(tab);
  if (!url) {
    return null;
  }

  const normalizedTitle =
    typeof tab.title === "string" && tab.title.trim().length > 0
      ? tab.title
      : url;

  return `[${escapeMarkdownTitle(normalizedTitle)}](${escapeMarkdownDestination(url)})`;
}

/**
 * Browser APIs do not guarantee query result order, so normalize it to the
 * visual tab-strip order before formatting.
 */
export function prepareTabs(tabs) {
  return [...tabs]
    .sort((left, right) => (left.index ?? 0) - (right.index ?? 0))
    .map((tab) => ({ tab, markdown: tabToMarkdown(tab) }))
    .filter((entry) => entry.markdown !== null);
}

export function formatTabsAsMarkdown(tabs) {
  return prepareTabs(tabs)
    .map((entry) => entry.markdown)
    .join("\n");
}

/**
 * A context menu may be opened on an unselected tab while another group is
 * highlighted. In that case, operating on the clicked tab is less surprising
 * than copying an unrelated selection.
 */
export function chooseContextMenuTabs(highlightedTabs, clickedTab) {
  if (!clickedTab) {
    return highlightedTabs;
  }

  const clickedTabIsHighlighted = highlightedTabs.some(
    (tab) => tab.id === clickedTab.id,
  );

  return clickedTabIsHighlighted ? highlightedTabs : [clickedTab];
}
