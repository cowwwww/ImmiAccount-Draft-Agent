function evidence(fields, docs, answers) {
  const norm = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();
  const accepted = Object.create(null),
    seen = new Set();
  for (const a of answers) {
    if (
      !a ||
      typeof a.key !== "string" ||
      typeof a.value !== "string" ||
      typeof a.quote !== "string" ||
      !Number.isInteger(a.source)
    )
      continue;
    const f = fields.find((f) => f.key === a.key);
    if (
      !f ||
      !docs[a.source] ||
      f.filled ||
      f.blocked ||
      !a.value.trim() ||
      a.value.length > 200 ||
      /^(xx|unknown|n\/a|null)$/i.test(a.value.trim())
    )
      continue;
    if (seen.has(a.key)) {
      delete accepted[a.key];
      continue;
    }
    seen.add(a.key);
    if (!norm(docs[a.source]).includes(norm(a.quote)) || !norm(a.quote))
      continue;
    if (f.choices.length && !f.choices.includes(a.value)) continue;
    // AI proposals for binary questions require human review, never default to No.
    if (
      /^(yes|no)$/i.test(a.value) ||
      /declar|health|criminal|character|consent|give details|visa history|signature|password/i.test(
        a.key,
      )
    )
      continue;
    if (!norm(a.quote).includes(norm(a.value))) continue;
    accepted[a.key] = a;
  }
  return accepted;
}
if (typeof module !== "undefined") module.exports = { evidence };
else if (
  typeof document !== "undefined" &&
  location.protocol === "chrome-extension:" &&
  document.getElementById("folder")?.tagName === "INPUT"
) {
  const el = (id) => document.getElementById(id);
  const files = el("files"),
    log = el("log");
  const native = async (message) => {
    let r;
    try {
      r = await chrome.runtime.sendNativeMessage("com.immi.draft", message);
    } catch {
      throw Error("本地读取服务未连接，请检查安装并重新打开窗口");
    }
    if (!r.ok) throw Error(r.error);
    return r.value;
  };
  const report = (line) => {
    const p = document.createElement("p");
    p.textContent = line;
    log.append(p);
  };
  let identity = {},
    docs = [],
    names = [],
    applicant = "",
    cache = new Map(),
    generation = 0;
  function discard() {
    generation++;
    identity = {};
    docs = [];
    names = [];
    cache.clear();
    log.replaceChildren();
    el("allow").checked = false;
    applicant = "";
  }
  el("folder").onchange = () => {
    discard();
    files.replaceChildren();
    const list = [...el("folder").files];
    for (const [i, f] of list.entries()) {
      if (
        !/\.(docx|txt|pdf|jpg|jpeg|heic|png)$/i.test(f.name) ||
        f.webkitRelativePath
          .split("/")
          .some((s) => s.startsWith(".") || s.startsWith("~$"))
      )
        continue;
      const label = document.createElement("label"),
        box = document.createElement("input");
      box.type = "checkbox";
      box.value = i;
      box.disabled = f.size > 12 * 1024 * 1024;
      label.append(
        box,
        f.webkitRelativePath + (box.disabled ? " · 超过 12 MB" : ""),
      );
      files.append(label);
    }
    el("count").textContent = "选择要分析的文件 · " + files.childElementCount;
    el("filelist").open = true;
  };
  el("passport").onchange = discard;
  files.onchange = discard;
  el("person").oninput = discard;
  el("allow").onchange = () => {
    if (!el("allow").checked) discard();
  };
  window.caseAgent = {
    clear() {
      discard();
      files.replaceChildren();
      el("folder").value = "";
      el("passport").value = "";
      el("person").value = "";
      el("count").textContent = "可选文件 · 默认不发送";
    },
    async prepare() {
      const selected = [...files.querySelectorAll(":checked")].map(
        (b) => el("folder").files[Number(b.value)],
      );
      const passport = el("passport").files[0];
      if (passport && !Object.keys(identity).length) {
        const g = generation;
        if (!el("person").value.includes(","))
          throw Error("请按 姓, 名 输入护照姓名");
        if (passport.size > 12 * 1024 * 1024) throw Error("护照文件超过 12 MB");
        const data = await new Promise((resolve, reject) => {
          let r = new FileReader();
          r.onload = () => resolve(r.result.split(",")[1]);
          r.onerror = () => reject(Error("文件读取失败"));
          r.readAsDataURL(passport);
        });
        const found = await native({
          op: "passport",
          applicant: el("person").value.trim(),
          ext: passport.name.split(".").pop(),
          data,
        });
        if (g !== generation) throw Error("已停止");
        if (!Object.keys(found).length)
          throw Error("护照校验未通过，请核对姓名或使用清晰原件");
        identity = found;
        report("本机护照校验通过 · " + Object.keys(found).join("、"));
      }
      if (!selected.length) return !!passport;
      if (
        selected.some(
          (f) => /passport|护照/i.test(f.name) || f.name === passport?.name,
        )
      )
        throw Error("护照请单独选择，仅在本机处理");
      if (!el("allow").checked || !el("person").value.trim())
        throw Error("填写主申请人姓名并确认所选材料的发送范围");
      if (docs.length) return true;
      let size = 0;
      const g = generation,
        results = [];
      for (const f of selected) {
        if (g !== generation) throw Error("材料选择已变化");
        el("bridge").textContent = "本机读取 " + f.name;
        const data = await new Promise((resolve, reject) => {
          let r = new FileReader();
          r.onload = () => resolve(r.result.split(",")[1]);
          r.onerror = () => reject(Error("文件读取失败"));
          r.readAsDataURL(f);
        });
        const body = await native({
          op: "extract",
          ext: f.name.split(".").pop(),
          data,
        });
        if (g !== generation) throw Error("已停止");
        size += body.length;
        if (size > 90000) throw Error("材料超过 9 万字，请减少所选文件");
        results.push(body);
      }
      docs = results;
      names = selected.map((f) => f.name);
      applicant = el("person").value.trim();
      el("filelist").open = false;
      el("bridge").textContent = "已读取 " + docs.length + " 份材料";
      return true;
    },
    exportCase() {
      return { identity, docs, applicant, names };
    },
  };
  native({ op: "ping" })
    .then(() => (el("bridge").textContent = "本机读取已连接"))
    .catch((e) => (el("bridge").textContent = e.message));
}
