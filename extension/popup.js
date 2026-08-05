const EXPECTED_CONTENT_SCRIPT_VERSION = "0.7.3";

const elements = {
  bridgeStatus: document.querySelector("#bridge-status"),
  pageState: document.querySelector("#page-state"),
  drafts: document.querySelector("#drafts"),
  selectAll: document.querySelector("#select-all"),
  selectedCount: document.querySelector("#selected-count"),
  preview: document.querySelector("#preview"),
  previewTitle: document.querySelector("#preview-title"),
  previewMeta: document.querySelector("#preview-meta"),
  batchProgress: document.querySelector("#batch-progress"),
  batchTitle: document.querySelector("#batch-title"),
  batchMeta: document.querySelector("#batch-meta"),
  progressBar: document.querySelector("#progress-bar"),
  refresh: document.querySelector("#refresh"),
  settings: document.querySelector("#settings"),
  fill: document.querySelector("#fill"),
  stop: document.querySelector("#stop"),
  message: document.querySelector("#message")
};

let drafts = [];
let selectedIds = [];
let activeTab = null;
let pageReady = false;
let pageStage = "unknown";
let activeBatch = null;
let refreshTimer = null;
let handledTerminalBatchAt = 0;

function setMessage(text, type = "") {
  elements.message.textContent = text;
  elements.message.className = `message ${type}`.trim();
}

function callBackground(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
      if (!response?.ok) return reject(new Error(response?.error || "扩展后台调用失败"));
      resolve(response.result);
    });
  });
}

function isMissingReceiverError(error) {
  const text = String(error?.message || error || "");
  return text.includes("Receiving end does not exist")
    || text.includes("Could not establish connection");
}

async function sendToTab(message) {
  if (!activeTab?.id) throw new Error("没有可用的当前标签页");
  try {
    return await chrome.tabs.sendMessage(activeTab.id, message);
  } catch (error) {
    if (!isMissingReceiverError(error)) throw error;
    await chrome.scripting.executeScript({
      target: { tabId: activeTab.id },
      files: ["content.js"]
    });
    await new Promise((resolve) => setTimeout(resolve, 150));
    return chrome.tabs.sendMessage(activeTab.id, message);
  }
}

function clearStaleConnectionError() {
  if (isMissingReceiverError(elements.message.textContent)) setMessage("");
}

function selectedDrafts() {
  const selected = new Set(selectedIds);
  return drafts.filter((draft) => selected.has(draft.id));
}

function updateSelectionUI() {
  selectedIds = drafts
    .filter((draft) => document.querySelector(`input[data-draft-id="${CSS.escape(draft.id)}"]`)?.checked)
    .map((draft) => draft.id);
  elements.selectedCount.textContent = `已选择 ${selectedIds.length} 条`;
  elements.selectAll.checked = drafts.length > 0 && selectedIds.length === drafts.length;
  elements.selectAll.indeterminate = selectedIds.length > 0 && selectedIds.length < drafts.length;
  renderPreview();
  updateActions();
}

function renderDrafts() {
  elements.drafts.innerHTML = "";
  if (!drafts.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "暂无可填入内容";
    elements.drafts.append(empty);
    selectedIds = [];
    updateSelectionUI();
    return;
  }

  const selected = new Set(selectedIds);
  for (const draft of drafts) {
    const label = document.createElement("label");
    label.className = "draft-item";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.dataset.draftId = draft.id;
    checkbox.checked = selected.has(draft.id);

    const info = document.createElement("span");
    info.className = "draft-info";
    const title = document.createElement("strong");
    title.textContent = draft.title || "无标题";
    const meta = document.createElement("small");
    meta.textContent = `${draft.status || "未设置"} · ${draft.imageCount} 张图${draft.dataSourceName ? ` · ${draft.dataSourceName}` : ""}`;
    info.append(title, meta);
    label.append(checkbox, info);
    elements.drafts.append(label);
  }
  updateSelectionUI();
}

function renderPreview() {
  const selected = selectedDrafts();
  if (!selected.length) {
    elements.preview.hidden = true;
    return;
  }
  elements.preview.hidden = false;
  elements.previewTitle.textContent = selected.length === 1
    ? selected[0].title || "无标题"
    : `已选择 ${selected.length} 条内容`;
  elements.previewMeta.textContent = selected.length === 1
    ? `${selected[0].imageCount} 张图 · ${(selected[0].tags || []).join(" / ") || "无话题"}`
    : selected.map((draft, index) => `${index + 1}. ${draft.title || "无标题"}`).join("\n");
}

function phaseLabel(phase) {
  const labels = {
    "waiting-upload": "等待图片上传页",
    claiming: "读取 Notion 内容",
    uploading: "上传图片",
    "waiting-editor": "等待文字编辑页",
    filling: "填写标题和正文",
    saving: "暂存草稿并离开",
    completed: "全部完成",
    stopped: "已停止"
  };
  return labels[phase] || phase || "准备中";
}

function renderBatch(batch) {
  activeBatch = batch || null;
  const active = Boolean(batch?.active);
  elements.batchProgress.hidden = !batch;
  elements.stop.hidden = !active;
  elements.refresh.disabled = active;
  elements.selectAll.disabled = active;
  elements.drafts.querySelectorAll("input[type='checkbox']").forEach((input) => {
    input.disabled = active;
  });

  if (!batch) {
    updateActions();
    return;
  }

  const total = batch.total || 0;
  const done = (batch.completed || 0) + (batch.failed || 0);
  const percent = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
  elements.batchTitle.textContent = active ? `正在处理 ${Math.min(done + 1, total)}/${total}` : "批量任务结果";
  elements.batchMeta.textContent = `${phaseLabel(batch.phase)}${batch.currentTitle ? `：${batch.currentTitle}` : ""} · 成功 ${batch.completed || 0} · 失败 ${batch.failed || 0}`;
  elements.progressBar.style.width = `${percent}%`;

  if (batch.lastError) setMessage(batch.lastError, "error");
  if (!active && batch.phase === "completed") {
    setMessage(`批量处理完成：成功 ${batch.completed || 0} 条，失败 ${batch.failed || 0} 条。`, batch.failed ? "error" : "success");
  }
  updateActions();
}

function updateActions() {
  const active = Boolean(activeBatch?.active);
  elements.fill.disabled = active || !pageReady || pageStage !== "upload" || selectedIds.length === 0;
  elements.fill.textContent = selectedIds.length > 1
    ? `开始批量暂存（${selectedIds.length}条）`
    : "上传并暂存到草稿箱";
}

async function inspectCurrentPage() {
  pageReady = false;
  pageStage = "unknown";
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTab = tab;
  if (!tab?.url?.startsWith("https://creator.xiaohongshu.com/")) {
    elements.pageState.textContent = "请先打开并登录小红书创作者中心的图文发布页面。";
    elements.pageState.className = "notice error";
    return;
  }

  const state = await sendToTab({ type: "CHECK_PAGE" });
  renderBatch(state.batch || null);
  if (state.contentScriptVersion !== EXPECTED_CONTENT_SCRIPT_VERSION) {
    elements.pageState.textContent = "当前页面仍在运行旧版插件脚本。请刷新小红书页面。";
    elements.pageState.className = "notice error";
    return;
  }
  if (!state.ready) {
    elements.pageState.textContent = state.error
      ? `页面检测失败：${state.error}`
      : `当前页面不是图文上传页或编辑页：${state.missing.join("、")}`;
    elements.pageState.className = "notice error";
    return;
  }

  pageReady = true;
  pageStage = state.stage;
  const batchText = state.batch?.active
    ? `；批量任务 ${state.batch.currentIndex + 1}/${state.batch.total}`
    : "";
  elements.pageState.textContent = `${state.label}已就绪${state.account ? `，当前账号：${state.account}` : ""}${batchText}`;
  elements.pageState.className = "notice ok";
  clearStaleConnectionError();
  updateActions();
}

async function loadNotionQueue(preserveSelection = true) {
  const oldSelection = preserveSelection ? [...selectedIds] : [];
  const diagnostic = await callBackground({ type: "NOTION_DIAGNOSE" });
  if (!diagnostic.configured) {
    elements.bridgeStatus.textContent = "尚未配置 Notion API";
    elements.bridgeStatus.className = "error";
    drafts = [];
    selectedIds = [];
    renderDrafts();
    const missing = [
      !diagnostic.tokenPresent ? "Token" : "",
      !diagnostic.databaseId ? "Database 页面 ID/链接" : ""
    ].filter(Boolean).join(" 和 ");
    setMessage(`请点击“API 配置”，补充 ${missing}。重新安装扩展后需要重新填写 Token。`, "error");
    return;
  }

  elements.bridgeStatus.className = "";
  elements.bridgeStatus.textContent = `Notion 已连接：${diagnostic.title}，正在读取队列…`;
  const result = await callBackground({ type: "NOTION_LIST" });
  drafts = result.items || [];
  selectedIds = oldSelection.filter((id) => drafts.some((draft) => draft.id === id));
  elements.bridgeStatus.textContent = `Notion 已连接 · 表格共 ${result.allCount || 0} 条 · 有图可处理 ${drafts.length} 条`;
  renderDrafts();
  if (result.withoutImages > 0) {
    setMessage(`已隐藏 ${result.withoutImages} 条没有图片的内容。图文任务必须在 Notion“图片”字段中至少有 1 张图片。`, "");
  }
  if (!drafts.length && result.allCount > 0) {
    const statusText = Object.entries(result.statusCounts || {})
      .map(([status, count]) => `${status} ${count}`)
      .join("，");
    const imageText = result.withoutImages > 0 ? `；其中 ${result.withoutImages} 条候选没有图片` : "";
    setMessage(`当前没有可处理的图文内容。状态统计：${statusText}${imageText}。`, "error");
  }
}

async function refresh() {
  setMessage("");
  elements.fill.disabled = true;

  try {
    await inspectCurrentPage();
  } catch (error) {
    pageReady = false;
    pageStage = "unknown";
    elements.pageState.textContent = `小红书页面连接失败：${error.message}。请重新加载扩展后刷新小红书页面。`;
    elements.pageState.className = "notice error";
  }

  if (activeBatch?.active) return;
  try {
    await loadNotionQueue();
  } catch (error) {
    elements.bridgeStatus.textContent = "Notion 连接失败";
    setMessage(error.message, "error");
    drafts = [];
    selectedIds = [];
    renderDrafts();
  }
}

async function pollBatch() {
  try {
    await inspectCurrentPage();
    if (!activeBatch?.active
      && ["completed", "stopped"].includes(activeBatch?.phase)
      && activeBatch.updatedAt !== handledTerminalBatchAt) {
      handledTerminalBatchAt = activeBatch.updatedAt;
      await loadNotionQueue(false);
    }
  } catch (error) {
    setMessage(error.message, "error");
  }
}

elements.settings.addEventListener("click", () => chrome.runtime.openOptionsPage());
elements.drafts.addEventListener("change", updateSelectionUI);
elements.selectAll.addEventListener("change", () => {
  elements.drafts.querySelectorAll("input[type='checkbox']").forEach((input) => {
    input.checked = elements.selectAll.checked;
  });
  updateSelectionUI();
});
elements.refresh.addEventListener("click", refresh);
elements.fill.addEventListener("click", async () => {
  if (!selectedIds.length) return;
  elements.fill.disabled = true;
  setMessage(`正在启动 ${selectedIds.length} 条批量任务…`);
  try {
    const response = await sendToTab({ type: "START_BATCH", ids: selectedIds });
    if (!response.ok) throw new Error(response.error || "批量任务启动失败");
    renderBatch(response.batch);
    setMessage("批量任务已启动，请保持小红书页面打开。", "success");
  } catch (error) {
    setMessage(error.message, "error");
    updateActions();
  }
});
elements.stop.addEventListener("click", async () => {
  try {
    const response = await sendToTab({ type: "STOP_BATCH" });
    if (!response.ok) throw new Error(response.error || "停止失败");
    renderBatch(response.batch);
    setMessage("已请求停止；当前内容暂存完成后将停止。", "success");
  } catch (error) {
    setMessage(error.message, "error");
  }
});

refresh();
refreshTimer = setInterval(pollBatch, 1500);
window.addEventListener("unload", () => clearInterval(refreshTimer));
