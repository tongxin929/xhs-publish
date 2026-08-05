if (globalThis.__XHS_NOTION_FILLER_CONTENT_LOADED__) {
  // Prevent duplicate observers/listeners when the side panel repairs a missing connection.
} else {
globalThis.__XHS_NOTION_FILLER_CONTENT_LOADED__ = true;

const BATCH_KEY = "xhsBatchState";
const LEGACY_PENDING_KEY = "xhsPendingDraft";
const CONTENT_SCRIPT_VERSION = "0.8.0";
const SAVE_BUTTON_TEXT = "暂存离开";

const SELECTORS = {
  title: [
    "input[placeholder*='标题']",
    "input.d-input",
    "input[type='text'][maxlength]"
  ],
  content: [
    "[contenteditable='true'][data-placeholder*='正文']",
    "[contenteditable='true'][data-placeholder*='描述']",
    ".ql-editor[contenteditable='true']",
    "div[contenteditable='true']"
  ],
  upload: [
    "input.upload-input[type='file']",
    ".upload-wrapper input[type='file']",
    ".drag-over input[type='file']",
    "input[type='file'][accept*='.jpg']",
    "input[type='file'][accept*='image']",
    "input[type='file'][multiple]"
  ],
  account: [
    "[class*='user-name']",
    "[class*='nickname']",
    "[class*='account-name']"
  ]
};

let batchPromise = null;
let processTimer = null;
let localUploadSession = null;

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function isVisible(element) {
  if (!element) return false;
  const style = getComputedStyle(element);
  const rect = element.getBoundingClientRect();
  return style.display !== "none"
    && style.visibility !== "hidden"
    && rect.width > 0
    && rect.height > 0;
}

function firstElement(selectors, preferVisible = true) {
  for (const selector of selectors) {
    const elements = [...document.querySelectorAll(selector)];
    if (!elements.length) continue;
    if (preferVisible) {
      const visible = elements.find(isVisible);
      if (visible) return visible;
    }
    return elements[0];
  }
  return null;
}

function clickableElementsByText(text) {
  const expected = String(text).replace(/\s+/g, "").trim();
  return [...document.querySelectorAll("button, [role='button'], a")].filter((element) => {
    const actual = String(element.textContent || "").replace(/\s+/g, "").trim();
    return actual === expected && isVisible(element) && !element.disabled;
  });
}

function findButtonByText(text) {
  return clickableElementsByText(text)[0] || null;
}

async function waitForButton(text, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const button = findButtonByText(text);
    if (button) return button;
    await wait(250);
  }
  throw new Error(`未找到“${text}”按钮`);
}

function clickSaveDraftButton(batch) {
  if ((batch.saveClickCount || 0) >= 2) return false;
  const button = clickableElementsByText(SAVE_BUTTON_TEXT)
    .find((element) => element.dataset.xhsBatchClicked !== "true");
  if (!button) return false;
  button.dataset.xhsBatchClicked = "true";
  button.click();
  batch.saveClickCount = (batch.saveClickCount || 0) + 1;
  batch.saveClickedAt = Date.now();
  return true;
}

async function tryReturnToUploadPage(batch) {
  const now = Date.now();
  if (now - (batch.lastNavigationAttempt || 0) < 1500) return false;
  const publishEntry = findButtonByText("发布笔记");
  if (publishEntry) {
    publishEntry.click();
    batch.lastNavigationAttempt = now;
    await setBatch(batch);
    return true;
  }
  const imageEntry = findButtonByText("上传图文");
  if (imageEntry) {
    imageEntry.click();
    batch.lastNavigationAttempt = now;
    await setBatch(batch);
    return true;
  }
  return false;
}

function inspectPage() {
  const title = firstElement(SELECTORS.title);
  const content = firstElement(SELECTORS.content);
  const upload = firstElement(SELECTORS.upload, false);
  const accountElement = firstElement(SELECTORS.account);

  if (title && content) {
    return {
      ready: true,
      stage: "editor",
      label: "文字编辑页",
      missing: [],
      account: accountElement?.textContent?.trim() || "",
      canSaveDraft: Boolean(findButtonByText(SAVE_BUTTON_TEXT))
    };
  }

  if (upload) {
    return {
      ready: true,
      stage: "upload",
      label: "图片上传页",
      missing: [],
      account: accountElement?.textContent?.trim() || "",
      upload: {
        className: upload.className || "",
        accept: upload.accept || "",
        multiple: Boolean(upload.multiple)
      }
    };
  }

  const missing = [];
  if (!upload) missing.push("图片上传控件");
  if (!title) missing.push("标题输入框");
  if (!content) missing.push("正文编辑器");
  return {
    ready: false,
    stage: "unknown",
    label: "未知页面",
    missing,
    account: accountElement?.textContent?.trim() || ""
  };
}

function setNativeInputValue(element, value) {
  const prototype = element instanceof HTMLTextAreaElement
    ? HTMLTextAreaElement.prototype
    : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  if (setter) setter.call(element, value);
  else element.value = value;
  element.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
  element.dispatchEvent(new Event("blur", { bubbles: true }));
}

function setEditableValue(element, value) {
  element.focus();
  element.textContent = "";
  const lines = String(value || "").split("\n");
  lines.forEach((line, index) => {
    if (index > 0) element.append(document.createElement("br"));
    element.append(document.createTextNode(line));
  });
  element.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
  element.dispatchEvent(new Event("blur", { bubbles: true }));
}

function base64ToBlob(base64, type) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type });
}

function callExtension(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
      if (!response?.ok) return reject(new Error(response?.error || "扩展后台调用失败"));
      resolve(response.result);
    });
  });
}

async function fileFromAsset(asset, index) {
  const downloaded = await callExtension({ type: "NOTION_DOWNLOAD_ASSET", asset });
  const type = downloaded.contentType || "image/jpeg";
  const blob = base64ToBlob(downloaded.base64, type);
  const extension = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
  return new File(
    [blob],
    downloaded.name || asset.name || `image-${index + 1}.${extension}`,
    { type }
  );
}

function uploadFileObjects(input, files) {
  if (!files?.length) throw new Error("没有可上传的本地图片");
  const transfer = new DataTransfer();
  files.forEach((file) => transfer.items.add(file));
  input.files = transfer.files;
  input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
  return files.length;
}

async function uploadImages(input, assets) {
  if (!assets?.length) throw new Error("Notion 内容中没有可用图片");
  const files = await Promise.all(assets.map(fileFromAsset));
  return uploadFileObjects(input, files);
}

async function startLocalDraft(draft, fileMetadata) {
  if (!draft?.id) throw new Error("缺少 Notion 内容");
  if (inspectPage().stage !== "upload") throw new Error("请先进入小红书图片上传页");
  const existing = await getBatch();
  if (existing?.active) throw new Error("已有任务正在执行");
  if (!Array.isArray(fileMetadata) || !fileMetadata.length) throw new Error("请至少选择一张本地图片");

  localUploadSession = {
    draftId: draft.id,
    files: fileMetadata.map((file) => ({
      name: file.name,
      type: file.type || "image/jpeg",
      size: file.size || 0,
      chunks: []
    }))
  };

  const batch = await setBatch({
    active: true,
    ids: [draft.id],
    currentIndex: 0,
    currentDraft: draft,
    imageSource: "local",
    phase: "receiving-local",
    completed: [],
    failed: [],
    stopRequested: false,
    lastError: "",
    startedAt: Date.now()
  });
  return batchSummary(batch);
}

function receiveLocalImageChunk(draftId, fileIndex, chunkIndex, chunk) {
  if (!localUploadSession || localUploadSession.draftId !== draftId) {
    throw new Error("本地图片传输会话不存在，请重新选择图片");
  }
  const file = localUploadSession.files[fileIndex];
  if (!file) throw new Error(`本地图片序号无效：${fileIndex}`);
  file.chunks[chunkIndex] = String(chunk || "");
  return { received: true };
}

async function commitLocalImages(draftId) {
  if (!localUploadSession || localUploadSession.draftId !== draftId) {
    throw new Error("本地图片传输会话已失效，请重新操作");
  }
  const batch = await getBatch();
  if (!batch?.active || batch.currentDraft?.id !== draftId) {
    throw new Error("当前 Notion 任务与本地图片不匹配");
  }
  if (inspectPage().stage !== "upload") throw new Error("当前已不在图片上传页");

  const files = localUploadSession.files.map((item, index) => {
    const base64 = item.chunks.join("");
    if (!base64) throw new Error(`图片“${item.name || index + 1}”没有接收到内容`);
    const blob = base64ToBlob(base64, item.type);
    return new File([blob], item.name || `local-image-${index + 1}.jpg`, { type: item.type });
  });
  const upload = firstElement(SELECTORS.upload, false);
  const imageCount = uploadFileObjects(upload, files);
  localUploadSession = null;
  batch.phase = "waiting-editor";
  batch.imageCount = imageCount;
  await setBatch(batch);
  scheduleProcess();
  return { imageCount, batch: batchSummary(batch) };
}

async function updateDraftStatus(draftId, status, error = "") {
  await callExtension({
    type: "NOTION_UPDATE_STATUS",
    id: draftId,
    status,
    error
  });
}

async function getBatch() {
  const result = await chrome.storage.local.get(BATCH_KEY);
  return result[BATCH_KEY] || null;
}

async function setBatch(batch) {
  const next = { ...batch, updatedAt: Date.now() };
  await chrome.storage.local.set({ [BATCH_KEY]: next });
  return next;
}

function batchSummary(batch) {
  if (!batch) return null;
  return {
    active: Boolean(batch.active),
    phase: batch.phase || "",
    total: batch.ids?.length || 0,
    currentIndex: batch.currentIndex || 0,
    currentTitle: batch.currentDraft?.title || "",
    imageSource: batch.imageSource || "notion",
    completed: batch.completed?.length || 0,
    failed: batch.failed?.length || 0,
    stopRequested: Boolean(batch.stopRequested),
    lastError: batch.lastError || "",
    updatedAt: batch.updatedAt || 0
  };
}

function buildBody(draft) {
  return [draft.content, ...(draft.tags || []).map((tag) => `#${tag}`)]
    .filter(Boolean)
    .join("\n\n");
}

async function fillEditor(draft) {
  const state = inspectPage();
  if (state.stage !== "editor") throw new Error("尚未进入标题和正文编辑页");
  const title = firstElement(SELECTORS.title);
  const content = firstElement(SELECTORS.content);
  const body = buildBody(draft);

  setNativeInputValue(title, draft.title || "");
  if (content instanceof HTMLInputElement || content instanceof HTMLTextAreaElement) {
    setNativeInputValue(content, body);
  } else {
    setEditableValue(content, body);
  }
}

async function markCurrentFailed(batch, error) {
  const draft = batch.currentDraft;
  if (draft?.id) {
    await updateDraftStatus(draft.id, "失败", error.message || String(error)).catch(() => {});
  }
  batch.failed = [
    ...(batch.failed || []),
    { id: draft?.id || batch.ids?.[batch.currentIndex] || "", title: draft?.title || "", error: error.message || String(error) }
  ];
  batch.currentIndex += 1;
  batch.currentDraft = null;
  batch.phase = "waiting-upload";
  batch.lastError = error.message || String(error);
  return setBatch(batch);
}

async function finishCurrent(batch) {
  const draft = batch.currentDraft;
  if (draft?.id) {
    await updateDraftStatus(draft.id, "已填入", "");
  }
  batch.completed = [
    ...(batch.completed || []),
    { id: draft?.id || "", title: draft?.title || "" }
  ];
  batch.currentIndex += 1;
  batch.currentDraft = null;
  batch.phase = "waiting-upload";
  batch.lastError = "";
  if (batch.stopRequested || batch.currentIndex >= batch.ids.length) {
    batch.active = false;
    batch.phase = batch.currentIndex >= batch.ids.length ? "completed" : "stopped";
  }
  return setBatch(batch);
}

async function processBatch() {
  if (batchPromise) return batchPromise;
  batchPromise = (async () => {
    let batch = await getBatch();
    if (!batch?.active) return batchSummary(batch);

    while (batch.active) {
      const page = inspectPage();

      if (!batch.currentDraft) {
        if (batch.stopRequested || batch.currentIndex >= batch.ids.length) {
          batch.active = false;
          batch.phase = batch.currentIndex >= batch.ids.length ? "completed" : "stopped";
          batch = await setBatch(batch);
          break;
        }
        if (page.stage !== "upload") {
          if (batch.phase !== "waiting-upload") {
            batch.phase = "waiting-upload";
            batch = await setBatch(batch);
          }
          break;
        }

        const id = batch.ids[batch.currentIndex];
        try {
          batch.phase = "claiming";
          batch = await setBatch(batch);
          batch.currentDraft = await callExtension({ type: "NOTION_CLAIM", id });
          batch.phase = "uploading";
          batch.currentStartedAt = Date.now();
          batch = await setBatch(batch);
        } catch (error) {
          batch.currentDraft = { id, title: "" };
          batch = await markCurrentFailed(batch, error);
          continue;
        }
      }

      try {
        if (["claiming", "uploading", "waiting-upload"].includes(batch.phase)) {
          if (page.stage !== "upload") break;
          batch.phase = "uploading";
          batch = await setBatch(batch);
          const upload = firstElement(SELECTORS.upload, false);
          const imageCount = await uploadImages(upload, batch.currentDraft.assets || []);
          batch.phase = "waiting-editor";
          batch.imageCount = imageCount;
          batch = await setBatch(batch);
          break;
        }

        if (["waiting-editor", "filling"].includes(batch.phase)) {
          if (page.stage !== "editor") break;
          batch.phase = "filling";
          batch = await setBatch(batch);
          await fillEditor(batch.currentDraft);
          await wait(800);
          await waitForButton(SAVE_BUTTON_TEXT);
          batch.saveClickCount = 0;
          if (!clickSaveDraftButton(batch)) throw new Error("无法点击“暂存离开”按钮");
          batch.phase = "saving";
          batch = await setBatch(batch);
          break;
        }

        if (batch.phase === "saving") {
          if (page.stage === "upload") {
            batch = await finishCurrent(batch);
            continue;
          }
          if (page.stage === "editor") {
            if (clickSaveDraftButton(batch)) batch = await setBatch(batch);
            break;
          }
          await tryReturnToUploadPage(batch);
          if (Date.now() - (batch.saveClickedAt || Date.now()) > 90000) {
            batch = await markCurrentFailed(batch, new Error("暂存后90秒内未能返回图片上传页"));
          }
          break;
        }

        break;
      } catch (error) {
        batch = await markCurrentFailed(batch, error);
        if (inspectPage().stage !== "upload") break;
      }
    }

    return batchSummary(batch);
  })().finally(() => {
    batchPromise = null;
  });
  return batchPromise;
}

async function startBatch(ids, claimedDraft = null) {
  const cleanIds = [...new Set((ids || []).filter(Boolean))];
  if (!cleanIds.length) throw new Error("请至少选择一条 Notion 内容");
  const existing = await getBatch();
  if (existing?.active) throw new Error("已有批量任务正在执行");
  if (inspectPage().stage !== "upload" && !claimedDraft) {
    throw new Error("请先进入小红书图片上传页再开始批量任务");
  }

  await chrome.storage.local.remove(LEGACY_PENDING_KEY);
  const batch = await setBatch({
    active: true,
    ids: cleanIds,
    currentIndex: 0,
    currentDraft: claimedDraft,
    phase: claimedDraft ? "uploading" : "waiting-upload",
    completed: [],
    failed: [],
    stopRequested: false,
    lastError: "",
    startedAt: Date.now()
  });
  scheduleProcess(0);
  return batchSummary(batch);
}

async function requestStop() {
  const batch = await getBatch();
  if (!batch?.active) return batchSummary(batch);
  batch.stopRequested = true;
  if (!batch.currentDraft || batch.phase === "receiving-local") {
    localUploadSession = null;
    batch.active = false;
    batch.phase = "stopped";
  }
  return batchSummary(await setBatch(batch));
}

function scheduleProcess(delay = 350) {
  clearTimeout(processTimer);
  processTimer = setTimeout(() => {
    processBatch().catch(() => {});
  }, delay);
}

const observer = new MutationObserver(() => scheduleProcess());
observer.observe(document.documentElement, { childList: true, subtree: true });
window.addEventListener("pageshow", () => scheduleProcess(0));
window.addEventListener("popstate", () => scheduleProcess());
setInterval(() => scheduleProcess(0), 1500);
scheduleProcess(0);

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "CHECK_PAGE") {
    Promise.all([Promise.resolve(inspectPage()), getBatch()])
      .then(([state, batch]) => sendResponse({
        ...state,
        contentScriptVersion: CONTENT_SCRIPT_VERSION,
        batch: batchSummary(batch)
      }))
      .catch((error) => sendResponse({ ready: false, stage: "unknown", missing: [], error: error.message }));
    return true;
  }
  if (message.type === "START_LOCAL_DRAFT") {
    startLocalDraft(message.draft, message.files)
      .then((batch) => sendResponse({ ok: true, batch }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message.type === "LOCAL_IMAGE_CHUNK") {
    Promise.resolve()
      .then(() => receiveLocalImageChunk(message.draftId, message.fileIndex, message.chunkIndex, message.chunk))
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message.type === "COMMIT_LOCAL_IMAGES") {
    commitLocalImages(message.draftId)
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message.type === "START_BATCH") {
    startBatch(message.ids)
      .then((batch) => sendResponse({ ok: true, batch }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message.type === "STOP_BATCH") {
    requestStop()
      .then((batch) => sendResponse({ ok: true, batch }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message.type === "GET_BATCH_STATE") {
    getBatch()
      .then((batch) => sendResponse({ ok: true, batch: batchSummary(batch) }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message.type === "FILL_DRAFT") {
    startBatch([message.draft.id], message.draft)
      .then((batch) => sendResponse({ ok: true, stage: "batch-started", batch }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
});
}
