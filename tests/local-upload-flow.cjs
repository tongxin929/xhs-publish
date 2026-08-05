const path = require("node:path");

let stage = "upload";
let messageListener = null;
let observerCallback = null;
const storage = {};
const statusLog = [];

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
class FakeFile {
  constructor(parts, name, options) {
    this.parts = parts;
    this.name = name;
    this.type = options.type;
  }
}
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
global.atob = (value) => Buffer.from(value, "base64").toString("binary");
global.Blob = class { constructor(parts, options) { this.parts = parts; this.type = options.type; } };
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
  const draft = {
    id: "local-one",
    title: "本地图片文案",
    content: "来自 Notion 的正文",
    tags: ["本地上传"],
    assets: []
  };
  await callContent({
    type: "START_LOCAL_DRAFT",
    draft,
    files: [{ name: "local.png", type: "image/png", size: 4 }]
  });
  await callContent({
    type: "LOCAL_IMAGE_CHUNK",
    draftId: draft.id,
    fileIndex: 0,
    chunkIndex: 0,
    chunk: "iVBORw=="
  });
  const committed = await callContent({ type: "COMMIT_LOCAL_IMAGES", draftId: draft.id });
  if (committed.imageCount !== 1) throw new Error("local image was not uploaded");

  const deadline = Date.now() + 6000;
  while (Date.now() < deadline) {
    const batch = storage.xhsBatchState;
    if (batch && !batch.active && batch.phase === "completed") {
      if (batch.completed.length !== 1 || batch.failed.length !== 0) throw new Error(JSON.stringify(batch));
      if (title.value !== draft.title || content.value !== `${draft.content}\n\n#本地上传`) {
        throw new Error(`Notion copy was not filled: ${title.value} / ${content.value}`);
      }
      const completed = statusLog.some(([id, status]) => id === draft.id && status === "已填入");
      if (!completed) throw new Error(`Notion status not updated: ${JSON.stringify(statusLog)}`);
      console.log("local upload flow ok", draft.id, upload.files.length);
      process.exit(0);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`local upload timeout: ${JSON.stringify(storage.xhsBatchState)}`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
