const path = require("node:path");

let stage = "upload";
let messageListener = null;
let observerCallback = null;
const storage = {};
const statusLog = [];
const drafts = {
  one: { id: "one", title: "第一条", content: "正文一", tags: ["测试"], assets: [{ name: "one.png", url: "mock://one" }] },
  two: { id: "two", title: "第二条", content: "正文二", tags: ["测试"], assets: [{ name: "two.png", url: "mock://two" }] }
};

class FakeElement {
  constructor(text = "") {
    this.textContent = text;
    this.dataset = {};
    this.disabled = false;
    this.value = "";
    this.files = [];
    this.multiple = true;
    this.accept = ".jpg,.jpeg,.png,.webp";
    this.className = "";
  }
  getBoundingClientRect() { return { width: 100, height: 30 }; }
  dispatchEvent(event) {
    if (event.type === "change" && this.className === "upload-input") {
      stage = "editor";
      observerCallback?.();
    }
    return true;
  }
  focus() {}
  append() {}
}
class FakeInput extends FakeElement {}
class FakeTextarea extends FakeElement {}
class FakeFile { constructor(parts, name, options) { this.parts = parts; this.name = name; this.type = options.type; } }
class FakeDataTransfer {
  constructor() {
    this._files = [];
    this.items = { add: (file) => this._files.push(file) };
  }
  get files() { return this._files; }
}

function saveButton() {
  const button = new FakeElement("暂存离开");
  button.click = () => {
    stage = "upload";
    observerCallback?.();
  };
  return button;
}

const upload = new FakeInput();
upload.className = "upload-input";
const title = new FakeInput();
const content = new FakeTextarea();

global.HTMLInputElement = FakeInput;
global.HTMLTextAreaElement = FakeTextarea;
global.File = FakeFile;
global.DataTransfer = FakeDataTransfer;
global.InputEvent = class { constructor(type) { this.type = type; } };
global.Event = class { constructor(type) { this.type = type; } };
global.getComputedStyle = () => ({ display: "block", visibility: "visible" });
global.document = {
  documentElement: {},
  querySelectorAll(selector) {
    if (selector.includes("button") || selector.includes("[role='button']")) {
      return stage === "editor" ? [saveButton()] : [];
    }
    if (selector.includes("type='file'") || selector.includes('type="file"')) {
      return stage === "upload" ? [upload] : [];
    }
    if (selector.includes("placeholder*='标题'") || selector.includes("input.d-input") || selector.includes("maxlength")) {
      return stage === "editor" ? [title] : [];
    }
    if (selector.includes("contenteditable") || selector.includes(".ql-editor")) {
      return stage === "editor" ? [content] : [];
    }
    if (selector.includes("user-name") || selector.includes("nickname") || selector.includes("account-name")) {
      return [];
    }
    return [];
  },
  createElement: () => new FakeElement(),
  createTextNode: (text) => ({ textContent: text })
};
global.window = { addEventListener() {} };
global.MutationObserver = class {
  constructor(callback) { observerCallback = callback; }
  observe() {}
};
const realSetInterval = global.setInterval;
global.setInterval = () => 0;

global.chrome = {
  storage: {
    local: {
      async get(key) {
        if (typeof key === "string") return { [key]: storage[key] };
        return { ...storage };
      },
      async set(values) { Object.assign(storage, values); },
      async remove(key) { delete storage[key]; }
    }
  },
  runtime: {
    lastError: null,
    onMessage: { addListener(listener) { messageListener = listener; } },
    sendMessage(message, callback) {
      if (message.type === "NOTION_CLAIM") return callback({ ok: true, result: { ...drafts[message.id], status: "填入中" } });
      if (message.type === "NOTION_DOWNLOAD_ASSET") return callback({ ok: true, result: { name: message.asset.name, contentType: "image/png", base64: "iVBORw==", size: 4 } });
      if (message.type === "NOTION_UPDATE_STATUS") {
        statusLog.push([message.id, message.status]);
        return callback({ ok: true, result: { ok: true } });
      }
      callback({ ok: false, error: `unexpected message ${message.type}` });
    }
  }
};

require(path.join(__dirname, "..", "extension", "content.js"));

function callContent(message) {
  return new Promise((resolve, reject) => {
    const keepAlive = messageListener(message, null, (response) => {
      if (!response?.ok) reject(new Error(response?.error || "content call failed"));
      else resolve(response);
    });
    if (keepAlive !== true) reject(new Error("listener did not stay alive"));
  });
}

(async () => {
  await callContent({ type: "START_BATCH", ids: ["one", "two"] });
  const deadline = Date.now() + 7000;
  while (Date.now() < deadline) {
    const batch = storage.xhsBatchState;
    if (batch && !batch.active && batch.phase === "completed") {
      if (batch.completed.length !== 2 || batch.failed.length !== 0) throw new Error(JSON.stringify(batch));
      const completedIds = statusLog.filter(([, status]) => status === "已填入").map(([id]) => id);
      if (completedIds.join(",") !== "one,two") throw new Error(`wrong completion order: ${completedIds}`);
      console.log("batch flow ok", completedIds.join(" -> "));
      global.setInterval = realSetInterval;
      process.exit(0);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`batch timeout: ${JSON.stringify(storage.xhsBatchState)}`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
