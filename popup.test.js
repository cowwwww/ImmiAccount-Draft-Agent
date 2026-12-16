const { JSDOM } = require("jsdom"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
const { window: w } = new JSDOM(fs.readFileSync("popup.html", "utf8"), {
  url: "chrome-extension://example/popup.html",
  runScripts: "outside-only",
});
const field = { key: "Family name", choices: [] };
let sent;
w.chrome = {
  tabs: {
    query: async () => [{ id: 8, url: "https://online.immi.gov.au/elp/app" }],
  },
  scripting: {
    executeScript: async () => [
      {
        result: {
          trn: "TEST123",
          title: "Primary applicant",
          page: 3,
          fields: [field, { key: "Other names?", choices: ["Yes", "No"] }],
        },
      },
    ],
  },
  runtime: {
    sendNativeMessage: async () => ({
      ok: true,
      value: { folder: "Example", items: [{ name: "file.txt", size: 44 }] },
    }),
    onMessage: { addListener() {} },
    sendMessage: async (m) => {
      sent = m;
      return "本页回读 1 项";
    },
  },
};
const vm = require("node:vm");
const ctx = vm.createContext({
  window: w,
  document: w.document,
  chrome: w.chrome,
  Option: w.Option,
  location: w.location,
  console,
});
for (const file of ["runner.js", "paste.js", "agent.js", "popup.js"])
  vm.runInContext(fs.readFileSync(file, "utf8"), ctx);
const el = (id) => w.document.getElementById(id);
setImmediate(async () => {
  assert.match(el("folderLabel").textContent, /1 \/ 1/);
  el("answers").value = "Family name: Sample";
  el("answers").oninput();
  assert.equal(el("apply").disabled, false);
  await el("allNo").onclick();
  await el("apply").onclick();
  assert.equal(sent.answers["Other names?"], "No");
  assert.equal(sent.answers["Family name"], "Sample");
  assert.equal(sent.advance, true);
  console.log("Popup scan, indexed folder, paste and confirmed No passed");
});
