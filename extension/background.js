const NOTION_API = "https://api.notion.com/v1";
const NOTION_VERSION = "2025-09-03";
const DEFAULTS = {
  notionToken: "",
  databaseId: ""
};

async function configureSidePanel() {
  if (!chrome.sidePanel?.setPanelBehavior) return;
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
}

chrome.runtime.onInstalled.addListener(() => {
  configureSidePanel().catch(console.error);
});
chrome.runtime.onStartup.addListener(() => {
  configureSidePanel().catch(console.error);
});
configureSidePanel().catch(console.error);

async function getConfig() {
  const saved = await chrome.storage.local.get(Object.keys(DEFAULTS));
  return { ...DEFAULTS, ...saved };
}

function normalizeNotionId(value) {
  const text = String(value || "").trim();
  const compactMatches = text.match(/[0-9a-fA-F]{32}/g);
  if (compactMatches?.length) {
    const compact = compactMatches[compactMatches.length - 1].toLowerCase();
    return `${compact.slice(0, 8)}-${compact.slice(8, 12)}-${compact.slice(12, 16)}-${compact.slice(16, 20)}-${compact.slice(20)}`;
  }
  const uuidMatch = text.match(/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/);
  return uuidMatch ? uuidMatch[0].toLowerCase() : "";
}

function requireConfig(config) {
  if (!config.notionToken) throw new Error("请先在插件设置中填写 Notion API Token");
  if (!normalizeNotionId(config.databaseId)) throw new Error("请填写有效的 Notion Database 页面 ID 或链接");
}

async function notionRequest(path, options = {}) {
  const config = await getConfig();
  requireConfig(config);
  let response;
  try {
    response = await fetch(`${NOTION_API}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${config.notionToken}`,
        "Notion-Version": NOTION_VERSION,
        "Content-Type": "application/json",
        ...(options.headers || {})
      }
    });
  } catch (error) {
    throw new Error(`无法访问 Notion API，请检查网络或代理设置：${error.message}`);
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) {
      throw new Error("Notion Token 无效或已被重新生成，请在 API 配置中更新 Token");
    }
    if (response.status === 403) {
      throw new Error("Notion Integration 没有读取该 Database 的权限，请在数据库页面添加对应连接");
    }
    if (response.status === 404) {
      throw new Error("找不到该 Notion Database。请检查页面 ID，并确认数据库已共享给 Integration");
    }
    if (response.status === 429) {
      throw new Error("Notion API 请求过于频繁，请稍后再试");
    }
    throw new Error(payload.message || payload.code || `Notion API ${response.status}`);
  }
  return payload;
}

function plainText(items = []) {
  return items.map((item) => item.plain_text || item.text?.content || "").join("");
}

async function getDatabaseInfo() {
  const config = await getConfig();
  requireConfig(config);
  const databaseId = normalizeNotionId(config.databaseId);
  const database = await notionRequest(`/databases/${databaseId}`);
  const dataSources = (database.data_sources || [])
    .map((source) => ({ id: source.id || "", name: source.name || "" }))
    .filter((source) => source.id);
  if (!dataSources.length) {
    throw new Error("该 Database 中没有可查询的 Data Source");
  }
  return {
    databaseId,
    title: plainText(database.title || []) || "Notion Database",
    dataSources
  };
}

function parseNotionAssets(properties) {
  return (properties["图片"]?.files || []).map((item, index) => {
    const url = item.file?.url || item.external?.url || "";
    return {
      name: item.name || `notion-image-${index + 1}`,
      url,
      expiryTime: item.file?.expiry_time || null,
      sourceType: item.type || (item.file ? "file" : item.external ? "external" : "unknown"),
      fileUploadId: item.file_upload?.id || ""
    };
  });
}

async function parseDraft(page) {
  const properties = page.properties || {};
  const assets = parseNotionAssets(properties);
  return {
    id: page.id,
    title: plainText(properties["标题"]?.title || []),
    content: plainText(properties["正文"]?.rich_text || []),
    tags: (properties["话题"]?.multi_select || []).map((item) => item.name),
    status: properties["状态"]?.select?.name || properties["状态"]?.status?.name || "",
    targetAccount: plainText(properties["目标账号"]?.rich_text || []),
    scheduledAt: properties["发布时间"]?.date?.start || null,
    assets,
    imageCount: assets.length,
    url: page.url || ""
  };
}

async function queryAllPages(dataSourceId) {
  const results = [];
  let cursor = null;
  do {
    const body = { page_size: 100 };
    if (cursor) body.start_cursor = cursor;
    const payload = await notionRequest(`/data_sources/${dataSourceId}/query`, {
      method: "POST",
      body: JSON.stringify(body)
    });
    results.push(...(payload.results || []));
    cursor = payload.has_more ? payload.next_cursor : null;
  } while (cursor);
  return results;
}

async function listDrafts(includeWithoutImages = false) {
  const database = await getDatabaseInfo();
  const settled = await Promise.allSettled(
    database.dataSources.map(async (source) => {
      const pages = await queryAllPages(source.id);
      const drafts = await Promise.all(pages.map(parseDraft));
      return drafts.map((draft) => ({
        ...draft,
        dataSourceId: source.id,
        dataSourceName: source.name
      }));
    })
  );

  const allItems = settled
    .filter((result) => result.status === "fulfilled")
    .flatMap((result) => result.value);
  if (!allItems.length && settled.every((result) => result.status === "rejected")) {
    throw settled[0].reason;
  }

  const allowedStatuses = new Set(["", "草稿", "待填入", "失败"]);
  const statusCandidates = allItems.filter((item) => allowedStatuses.has(item.status));
  const withImages = statusCandidates.filter((item) => item.imageCount > 0);
  const items = includeWithoutImages ? statusCandidates : withImages;
  const withoutImages = statusCandidates.length - withImages.length;
  const statusCounts = allItems.reduce((counts, item) => {
    const status = item.status || "未设置";
    counts[status] = (counts[status] || 0) + 1;
    return counts;
  }, {});
  return {
    items,
    allCount: allItems.length,
    statusCandidateCount: statusCandidates.length,
    withoutImages,
    statusCounts
  };
}

async function getDraft(id) {
  return parseDraft(await notionRequest(`/pages/${encodeURIComponent(id)}`));
}

async function updateStatus(id, status, error = "") {
  await notionRequest(`/pages/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({
      properties: {
        "状态": { select: { name: status } },
        "错误信息": {
          rich_text: error
            ? [{ type: "text", text: { content: String(error).slice(0, 1900) } }]
            : []
        }
      }
    })
  });
  return { ok: true };
}

async function claimDraft(id) {
  const draft = await getDraft(id);
  if (!["", "草稿", "待填入", "失败"].includes(draft.status)) {
    throw new Error(`当前状态为“${draft.status}”，不能重复领取`);
  }
  await updateStatus(id, "填入中", "");
  return getDraft(id);
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

async function downloadAsset(asset) {
  if (!asset?.url) {
    if (asset?.fileUploadId) {
      throw new Error(`图片“${asset.name}”尚未提供下载地址，请在 Notion 中确认文件已上传完成`);
    }
    throw new Error(`图片“${asset?.name || "未命名"}”缺少下载地址`);
  }
  const response = await fetch(asset.url, { cache: "no-store" });
  if (!response.ok) throw new Error(`Notion 图片下载失败：${response.status}`);
  const buffer = await response.arrayBuffer();
  if (!buffer.byteLength) throw new Error("Notion 图片内容为空");
  const contentType = response.headers.get("content-type") || "image/jpeg";
  return {
    name: asset.name || "notion-image.jpg",
    contentType,
    base64: arrayBufferToBase64(buffer),
    size: buffer.byteLength
  };
}

async function testConnection() {
  const database = await getDatabaseInfo();
  return {
    ok: true,
    title: database.title,
    databaseId: database.databaseId,
    dataSourceCount: database.dataSources.length,
    dataSources: database.dataSources
  };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const run = async () => {
    switch (message.type) {
      case "GET_NOTION_CONFIG": {
        const config = await getConfig();
        return {
          configured: Boolean(config.notionToken && normalizeNotionId(config.databaseId)),
          databaseId: normalizeNotionId(config.databaseId)
        };
      }
      case "NOTION_TEST":
        return testConnection();
      case "NOTION_DIAGNOSE": {
        const config = await getConfig();
        if (!config.notionToken || !normalizeNotionId(config.databaseId)) {
          return {
            configured: false,
            tokenPresent: Boolean(config.notionToken),
            databaseId: normalizeNotionId(config.databaseId)
          };
        }
        const connection = await testConnection();
        return { configured: true, connected: true, ...connection };
      }
      case "NOTION_LIST":
        return listDrafts(Boolean(message.includeWithoutImages));
      case "NOTION_GET":
        return getDraft(message.id);
      case "NOTION_CLAIM":
        return claimDraft(message.id);
      case "NOTION_DOWNLOAD_ASSET":
        return downloadAsset(message.asset);
      case "NOTION_UPDATE_STATUS":
        return updateStatus(message.id, message.status, message.error || "");
      default:
        throw new Error("未知扩展消息");
    }
  };

  run()
    .then((result) => sendResponse({ ok: true, result }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
});
