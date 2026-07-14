const target = document.querySelector("#clipboard-target");

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.target !== "offscreen" || message.type !== "copy-text") {
    return false;
  }

  try {
    target.value = String(message.text);
    target.focus();
    target.select();

    if (!document.execCommand("copy")) {
      throw new Error("document.execCommand('copy') returned false.");
    }

    sendResponse({ ok: true });
  } catch (error) {
    sendResponse({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }

  return false;
});
