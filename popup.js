const $ = (id) => document.getElementById(id);
let tab,
  info,
  library = {},
  mode = "paste",
  busy = false,
  plan = {},
  epoch = 0;
const say = (text) => ($("status").textContent = text);
const host = async (op, p = {}) => {
  const r = await chrome.runtime.sendNativeMessage("com.immi.draft", {
    op,
    trn: info.trn,
    ...p,
  });
  if (!r?.ok) throw Error(r?.error || "本地读取器不可用");
  return r.value;
};
const send = (name, data = {}) =>
  chrome.runtime.sendMessage({
    name,
    tabId: tab.id,
    trn: info.trn,
    page: info.page,
    title: info.title,
    advance: !info.special && $("next").checked,
    ...data,
  });
function bind(id, fn) {
  $(id).onclick = async () => {
    try {
      await fn();
    } catch (e) {
      say(e.message);
    }
  };
}
function displayLibrary(data) {
  library = data;
  assistPage(data.items);
  const items = data.items || [],
    failed = items.filter((i) => i.error).length;
  $("folderLabel").textContent = data.folder
    ? data.folder +
      " · 已读 " +
      (items.length - failed) +
      " / " +
      items.length +
      " · 失败 " +
      failed
    : "尚未选择文件夹";
  $("files").replaceChildren();
  $("primaryName").value = data.roles?.passport?.name || "";
  $("sponsorName").value =
    data.roles?.sponsor_passport?.name ||
    data.roles?.sponsor_licence?.name ||
    "";
  for (const k of ["passport", "sponsor_passport", "sponsor_licence"]) {
    $(k).replaceChildren(
      new Option($(k).getAttribute("aria-label") + " · 选择文件", ""),
    );
    items.forEach((f, i) => {
      if (!f.error && /\.(pdf|jpeg|jpg|png|heic)$/i.test(f.name))
        $(k).add(
          new Option(f.name, i, false, f.name === data.roles?.[k]?.file),
        );
    });
  }
  items.forEach((f, i) => {
    const label = document.createElement("label"),
      box = document.createElement("input");
    box.type = "checkbox";
    box.disabled = !!(f.error || f.kind || f.size > 90000);
    box.value = i;
    label.append(
      box,
      f.name +
        " · " +
        (f.error || f.size + " 字") +
        (box.disabled && !f.error ? "（仅本机）" : ""),
    );
    $("files").append(label);
  });
}
function setMode(next) {
  mode = next;
  for (const k of ["paste", "folder", "family"])
    $(k + "Tab").classList.toggle("on", k === mode);
  $("folder").hidden = mode !== "folder";
  $("editor").hidden = mode === "folder";
  $("target").hidden = mode === "family";
  $("batch").hidden = mode !== "paste" || !$("questions").children.length;
  $("help").textContent =
    mode === "family"
      ? "每人一行，复制 Excel 或逗号分隔，依次为姓、名、性别、出生日期、婚姻状态、与申请人关系、是否已故。仅在对应家庭成员列表运行。"
      : "粘贴整页问答、键值对或两列表格。只有一段答案时，在上方指定字段。";
  $("answers").placeholder =
    mode === "family"
      ? "EXAMPLE,Alex,Male,05 Dec 1960,Married,Father,No"
      : "Family name: EXAMPLE\nGiven names: ALEX\nDate of birth: 05 Dec 2000";
  $("answers").value = "";
  $("target").value = "";
  for (const b of $("questions").querySelectorAll("input")) b.checked = false;
  preview();
  if (mode !== "folder") $("answers").focus();
}
function preview() {
  $("apply").disabled = true;
  $("report").textContent = "";
  $("apply").textContent = "填写当前页";
  plan = {};
  if (!info || busy || mode === "folder") return;
  try {
    if (mode === "family") {
      if (!/immediate family members$/i.test(info.title))
        throw Error("请在申请人或担保人的 Immediate Family Members 列表页使用");
      const members = familyRecords($("answers").value);
      plan = { members };
      $("report").textContent = members
        .map(
          (x) =>
            x["Family name"] +
            " " +
            x["Given names"] +
            " · " +
            x["Relationship to applicant"],
        )
        .join("\n");
      $("apply").textContent = "逐人添加并确认 · " + members.length + " 位";
      $("apply").disabled = !members.length;
      return;
    }
    const { answers, skipped } = pastedAnswers(
      $("answers").value,
      info.fields,
      $("target").value,
    );
    for (const box of $("questions").querySelectorAll("input:checked")) {
      if (Object.hasOwn(answers, box.value))
        throw Error("勾选内容与粘贴答案重复，请取消勾选");
      answers[box.value] = "No";
    }
    plan = { answers, raw: $("target").value ? "" : $("answers").value };
    const keys = Object.keys(answers);
    $("report").textContent =
      keys.map((k) => k + " → " + answers[k].slice(0, 55)).join("\n") +
      (skipped ? "\n部分内容未匹配或已填写，请核对预览。" : "");
    $("apply").textContent = "填写当前页 · " + keys.length + " 项";
    $("apply").disabled = !keys.length;
  } catch (e) {
    $("report").textContent = e.message;
  }
}
async function scan() {
  const id = ++epoch;
  info = null;
  $("apply").disabled = true;
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url?.startsWith("https://online.immi.gov.au/elp/"))
    throw Error("请切换到 ImmiAccount 的 47SP 表单");
  const [result] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: step,
    args: [null, {}, false, false, 0],
  });
  if (id !== epoch) return;
  if (!result.result || result.result.stop)
    throw Error(result.result?.message || "无法识别表单");
  info = result.result;
  assistPage();
  $("page").textContent =
    (info.page ? info.page + "/27 · " : "") +
    info.title +
    " · 尾号 " +
    info.trn.slice(-4);
  $("target").replaceChildren(new Option("自动匹配整页 / 选择单个字段", ""));
  $("questions").replaceChildren();
  for (const f of info.fields) {
    if (f.blocked || f.filled) continue;
    $("target").add(new Option(f.key, f.key));
    if (
      f.choices.length === 2 &&
      f.choices.includes("Yes") &&
      f.choices.includes("No")
    ) {
      const box = document.createElement("input"),
        label = document.createElement("label");
      box.type = "checkbox";
      box.value = f.key;
      box.onchange = preview;
      label.append(box, f.key);
      $("questions").append(label);
    }
  }
  $("batchTitle").textContent =
    "批量确认 No · " + $("questions").children.length + " 道待答";
  $("batch").hidden = mode !== "paste" || !$("questions").children.length;
  preview();
  try {
    const data = await host("library");
    if (id === epoch) displayLibrary(data);
  } catch {
    $("folderLabel").textContent = "本机读取器未连接，粘贴功能可用";
  }
}
for (const k of ["paste", "folder", "family"])
  bind(k + "Tab", () => setMode(k));
$("answers").oninput = $("target").onchange = preview;
bind("allNo", () => {
  const { answers } = pastedAnswers(
    $("answers").value,
    info.fields,
    $("target").value,
  );
  const boxes = [...$("questions").querySelectorAll("input")].filter((b) => {
    if (!Object.hasOwn(answers, b.value)) return true;
    b.checked = false;
    return false;
  });
  const checked = !boxes.every((b) => b.checked);
  for (const b of boxes) b.checked = checked;
  preview();
});
bind("reload", async () => {
  setMode(mode);
  await scan();
  say("");
});
bind("clear", () => {
  setMode(mode);
  say("");
});
bind("stop", async () => say(await send("cancelRun")));
bind("choose", async () => {
  say("请选择文件夹…");
  say(await send("choose"));
  displayLibrary(await host("library"));
});
bind("forget", async () => {
  await host("forget");
  displayLibrary({});
  say("文件夹索引已移除，原件未改动");
});
bind("autoRun", async () => say(await send("direct")));
bind("match", async () => {
  const data = await host("suggest", {
    keys: info.fields.map((x) => x.key.toLowerCase()),
  });
  if (!data.pairs) throw Error("请先选择案件文件夹");
  if (
    /immediate family members$/i.test(info.title) &&
    data.family.length === 1
  ) {
    setMode("family");
    $("answers").value = data.family[0];
  } else {
    setMode("paste");
    $("answers").value = data.pairs.map(([k, v]) => k + ": " + v).join("\n");
  }
  preview();
  say(
    $("answers").value
      ? "请核对人名与匹配结果。"
      : "未找到明确的同名字段，可用粘贴或授权材料匹配。",
  );
});
bind("cloud", async () => {
  const ids = [...$("files").querySelectorAll("input:checked")].map(
    (n) => +n.value,
  );
  if (!ids.length) throw Error("请勾选获准发送的资料");
  say("正在匹配…");
  const docs = [];
  for (const index of ids) docs.push(await host("document", { index }));
  if (docs.join("").length > 90000)
    throw Error("已选文字超过 9 万字，请减少选择");
  const fields = info.fields.filter(
    (f) =>
      !f.blocked &&
      !f.filled &&
      !/passport|health|identity number|criminal|declar/i.test(f.key),
  );
  const r = await host("answer", {
    documents: docs,
    fields,
    page: info.title,
    applicant: info.title,
  });
  const good = evidence(fields, docs, r);
  setMode("paste");
  $("answers").value = Object.values(good)
    .map((a) => a.key + ": " + a.value)
    .join("\n");
  preview();
  say("仅显示有原文依据的候选值，请核对");
});
bind("apply", async () => {
  if (busy || !info) return;
  preview();
  if ($("apply").disabled) return;
  busy = true;
  $("apply").disabled = true;
  say("正在填写并核对…");
  try {
    const out = await send("apply", plan);
    say(out);
    if (/^(本页回读|已核对)/.test(out)) $("answers").value = "";
  } finally {
    busy = false;
    await scan();
  }
});
chrome.runtime.onMessage.addListener((m) => {
  if (m.status && m.tabId === tab?.id) say(m.status);
});
$("answers").focus();
scan().catch((e) => {
  $("page").textContent = "未连接表单";
  say(e.message);
});

bind("saveRoles", async () => {
  const roles = {};
  for (const k of ["passport", "sponsor_passport", "sponsor_licence"]) {
    if ($(k).value === "") continue;
    const name = $(k === "passport" ? "primaryName" : "sponsorName")
      .value.trim()
      .replace(/,\s*/, ", ");
    if (!name.includes(", ")) throw Error("请填写 FAMILY, GIVEN");
    roles[k] = { index: +$(k).value, name };
  }
  await host("roles", { roles });
  say("已保存本申请的证件对应关系");
});

function assistPage(items = []) {
  const kind = info.special,
    panel = $("assist");
  panel.hidden = !kind;
  $("next").disabled = $("autoRun").disabled = !!kind;
  if (!kind) return;
  const lines = [
    {
      terms: "条款 · 可填普通信息，请本人阅读并接受。",
      review: "审核 · 检查可见的 XX、TBC、未答标记和错误提示。请回原页修改。",
      declaration: "声明 · 可粘贴普通文字，声明选项及签署请本人完成。",
      upload:
        "上传 · 下列文件仅按名称推荐，请核对人名和内容后自行上传。可粘贴附件说明。",
      final: "最终核对 · 请本人确认并提交。",
    }[kind],
  ];
  if (info.flags?.length) lines.push("请核查：" + info.flags.join("、"));
  else if (kind === "review")
    lines.push("未找到明显占位符或报错，仍需核对答案。");
  const manual = info.fields.filter((f) => f.blocked && !f.filled);
  if (manual.length)
    lines.push("需要本人处理：" + manual.map((f) => f.key).join("、"));
  if (kind === "upload") {
    const patterns = [
      /passport|travel document|护照/i,
      /birth|出生/i,
      /marriage|结婚/i,
      /divorce|离婚/i,
      /police|character|无犯罪/i,
      /relationship|关系/i,
      /identity|licen[cs]e|驾照|身份证/i,
      /financial|bank|银行/i,
      /citizenship|入籍/i,
      /residence|住址/i,
    ];
    const names = items.filter((f) => !f.error).map((f) => f.name);
    for (const category of info.categories || []) {
      const matches = names.filter((name) =>
        patterns.some((p) => p.test(category) && p.test(name.split("/").pop())),
      );
      lines.push(category + " → " + (matches.join("、") || "未匹配"));
    }
    if (!info.categories?.length) lines.push("请展开附件类别，再点重读本页。");
  }
  panel.textContent = lines.join("\n");
}
