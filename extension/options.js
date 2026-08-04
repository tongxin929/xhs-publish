const DEFAULTS = {
  notionToken: "",
  databaseId: ""
};

const token = document.querySelector("#token");
const database = document.querySelector("#database");
const message = document.querySelector("#message");

function setMessage(text, error = false) {
  message.textContent = text;
  message.className = error ? "error" : "";
}

async function load() {
  const saved = await chrome.storage.local.get(Object.keys(DEFAULTS));
  const config = { ...DEFAULTS, ...saved };
  token.value = config.notionToken;
  database.value = config.databaseId;
}

async function save() {
  const config = {
    notionToken: token.value.trim(),
    databaseId: database.value.trim()
  };
  if (!config.notionToken || !config.databaseId) {
    throw new Error("Token 和 Database 页面 ID/链接均不能为空");
  }
  await chrome.storage.local.set(config);
  await chrome.storage.local.remove("dataSourceId");
  setMessage("配置已保存在本机浏览器中。");
}

function callBackground(messageData) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(messageData, (response) => {
      if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
      if (!response?.ok) return reject(new Error(response?.error || "调用失败"));
      resolve(response.result);
    });
  });
}

document.querySelector("#toggle-token").addEventListener("click", (event) => {
  const show = token.type === "password";
  token.type = show ? "text" : "password";
  event.currentTarget.textContent = show ? "隐藏" : "显示";
});

document.querySelector("#save").addEventListener("click", async () => {
  try {
    await save();
  } catch (error) {
    setMessage(error.message, true);
  }
});

document.querySelector("#test").addEventListener("click", async () => {
  try {
    await save();
    setMessage("正在连接 Notion…");
    const result = await callBackground({ type: "NOTION_TEST" });
    setMessage(`连接成功：${result.title}，发现 ${result.dataSourceCount} 个数据源`);
  } catch (error) {
    setMessage(`连接失败：${error.message}`, true);
  }
});

load();
