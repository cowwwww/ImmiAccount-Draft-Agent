// One isolated-world operation per poll. Never return existing field values.
function step(caseId, plan, advance, write, expected) {
  const norm = (x) =>
    (x || "")
      .replace(/\s+/g, " ")
      .replace(/[ *:]+$/, "")
      .trim();
  const text = (n) => norm(n?.innerText || n?.textContent);
  const visible = (n) =>
    n.getClientRects().length &&
    !n.closest("[hidden],[aria-hidden=true]") &&
    (!n.checkVisibility ||
      n.checkVisibility({ visibilityProperty: true, opacityProperty: true }));
  const all = (sel, root = document) =>
    [...root.querySelectorAll(sel)].filter(visible);
  const body = document.body.innerText;
  const trn = body.match(/\(TRN\)\s*:\s*([A-Z0-9]+)/i)?.[1];
  const page = Number(body.match(/(?:^|\s)(\d+)\s*\/\s*27(?:\s|$)/)?.[1]);
  const title = text(all("h2")[0]);
  const stop = (message) => ({ message, stop: true });
  if (
    location.origin !== "https://online.immi.gov.au" ||
    !location.pathname.startsWith("/elp/")
  )
    return stop("已离开申请页");
  if (!trn || !page || !title) return stop("无法确认申请或页码，请重新识别");
  if (caseId && trn !== caseId) return stop("申请已变化，请关闭本窗口");
  if (
    !body.includes("Application for migration to Australia by a partner") ||
    page < 2 ||
    page >= 27 ||
    all("h1,h2,h3,legend,button,input[type=submit]").some((n) =>
      /\b(terms and conditions|declarations?|consent|payment|pay|lodge|submit|sign|review|attach documents|upload)\b/i.test(
        text(n) || n.value,
      ),
    )
  )
    return stop("条款、审核、声明、上传或其他非填表页面，已停止");
  const result = { trn, page, title, fields: [] };
  const data = plan?.[page];
  const valid = write && page === expected && data?.title === title;
  const inputs = all("input,select,textarea").filter(
    (n) =>
      !["hidden", "button", "reset", "submit", "image"].includes(n.type) &&
      !n.matches(":disabled") &&
      !n.readOnly,
  );
  const label = (n) =>
    norm(
      n.getAttribute("aria-label") ||
        [...(n.labels || [])]
          .map((l) => {
            const copy = l.cloneNode(true);
            copy
              .querySelectorAll("select,textarea,input")
              .forEach((e) => e.remove());
            return norm(copy.textContent);
          })
          .join(" ") ||
        (n.getAttribute("aria-labelledby") || "")
          .split(" ")
          .map((id) => text(document.getElementById(id)))
          .join(" ")
          .trim(),
    );
  const groups = new Map();
  for (const n of inputs) {
    const key = n.type === "radio" && n.name ? n.name : n;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(n);
  }
  const entries = [...groups.values()].map((nodes) => {
    const n = nodes[0],
      radio = n.type === "radio";
    let key = label(n);
    if (radio) {
      let p = n.parentElement;
      key = "";
      while (p && p.tagName !== "FORM" && p !== document.body) {
        if (
          nodes.every((b) => p.contains(b)) &&
          p.querySelectorAll("input[type=radio]").length === nodes.length
        ) {
          key = norm(
            p.getAttribute("aria-label") ||
              text(p.querySelector("legend")) ||
              text(p).split(label(n) || "\n")[0],
          );
          if (key && key.length < 220) break;
        }
        p = p.parentElement;
      }
    }
    const choices = radio
      ? nodes.map(label)
      : n.tagName === "SELECT"
        ? [...n.options].filter((o) => !o.disabled && o.value).map(text)
        : [];
    const filled = radio
      ? nodes.some((b) => b.checked)
      : n.type === "checkbox"
        ? n.checked
        : !!n.value;
    return { key, n, nodes, radio, choices, filled };
  });
  const forms = new Set(inputs.map((n) => n.form));
  if (!entries.length || forms.size !== 1 || forms.has(null))
    return stop("未找到唯一表单，请人工检查");
  let pending = false,
    conflict = false;
  for (const { key, n, nodes, radio, choices, filled } of entries) {
    const blocked =
      !key ||
      entries.filter((e) => e.key === key).length !== 1 ||
      !["radio", "text", "email", "tel", "textarea", "select-one"].includes(
        n.type,
      ) ||
      /declaration|agree|consent|signature|password/i.test(key) ||
      (radio && choices.some((x) => !x));
    const v =
      valid && Object.hasOwn(data.answers, key) ? data.answers[key] : null;
    const current = radio
      ? label(nodes.find((b) => b.checked) || n)
      : n.tagName === "SELECT"
        ? text(n.selectedOptions[0])
        : n.value;
    if (filled && v && v !== current) conflict = true;
    if (!filled || blocked) pending = true;
    result.fields.push({ key: key || "未识别字段", choices, filled, blocked });
  }
  if (!valid) return result;
  if (conflict) return stop("已有答案与计划不符，已保留原值");
  if (
    all("[aria-invalid=true],[role=alert],.error").some(
      (n) => text(n) || n.matches("[aria-invalid=true]"),
    )
  )
    return stop("网站提示错误，请检查");
  for (const [
    idx,
    { key, n, nodes, radio, choices, filled },
  ] of entries.entries()) {
    const v = Object.hasOwn(data.answers, key) ? data.answers[key] : null;
    if (
      filled ||
      result.fields[idx].blocked ||
      typeof v !== "string" ||
      !v.trim() ||
      /^xx$/i.test(v.trim())
    )
      continue;
    if (choices.length && choices.filter((x) => x === v).length !== 1) continue;
    if (radio) nodes[choices.indexOf(v)].click();
    else {
      const option =
        n.tagName === "SELECT"
          ? [...n.options].find((o) => !o.disabled && o.value && text(o) === v)
          : null;
      if (
        (n.tagName === "SELECT" && !option) ||
        (n.maxLength >= 0 && v.length > n.maxLength)
      )
        continue;
      n.value = option ? option.value : v;
      if (!n.validity.valid || !n.value) {
        n.value = "";
        continue;
      }
      for (const type of ["input", "change"])
        n.dispatchEvent(new Event(type, { bubbles: true }));
    }
    return { ...result, changed: key };
  }
  if (pending || !advance || all(":invalid").length) return result;
  if (
    (!data.reviewed && !Object.keys(data.answers).length) ||
    Object.keys(data.answers).some((k) => !entries.some((e) => e.key === k))
  )
    return result;
  const next = all("button,input[type=button],input[type=submit]").filter(
    (b) =>
      (text(b) || b.value) === "Next" &&
      !b.matches(":disabled,[aria-disabled=true]") &&
      forms.has(b.form),
  );
  if (next.length !== 1) return stop("没有唯一可用的 Next");
  next[0].click();
  return { ...result, clicked: true };
}
function dateValue(k, v) {
  if (!/\bdate\b/i.test(k)) return v;
  const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
  const a = v.match(/^(\d{4})-(\d\d)-(\d\d)$/),
    b = v.match(/^(\d{1,2}) ([a-z]{3}) (\d{4})$/i);
  const year = +(a?.[1] || b?.[3]),
    day = +(a?.[3] || b?.[1]),
    month = a
      ? +a[2]
      : months.findIndex((m) => m.toLowerCase() === b?.[2].toLowerCase()) + 1;
  if (!(
    year >= 1000 &&
    month > 0 &&
    month <= 12 &&
    day >= 1 &&
    day <= new Date(Date.UTC(year, month, 0)).getUTCDate()
  ))
    throw Error("日期请用 05 Dec 2026");
  return String(day).padStart(2, "0") + " " + months[month - 1] + " " + year;
}
if (typeof module !== "undefined") module.exports = { step, dateValue };
else {
  const $ = (id) => document.getElementById(id),
    tabId = Number(location.hash.slice(1));
  let id,
    epoch = 0,
    current;
  const say = (s) => ($("status").textContent = s);
  const pause = () => {
    epoch++;
    $("start").disabled = true;
    $("refresh").disabled = false;
  };
  const run = async (plan, advance, write, expected = 0) => {
    const [r] = await chrome.scripting.executeScript({
      target: { tabId },
      func: step,
      args: [id || null, plan, advance, write, expected],
    });
    if (!r?.result) throw Error("无法读取原标签页");
    return r.result;
  };
  function draw(r) {
    pause();
    $("fields").replaceChildren();
    if (r.stop) {
      say(r.message);
      return;
    }
    id = r.trn;
    current = r;
    let missing = 0;
    for (const f of r.fields) {
      const l = document.createElement("label");
      l.textContent =
        f.key + (f.blocked ? " · 手动核对" : f.filled ? " · 已填" : " · XX");
      if (!f.filled && !f.blocked) {
        const e = document.createElement(
          f.choices.length ? "select" : "textarea",
        );
        if (f.choices.length) {
          e.add(new Option("XX · 待确认", ""));
          for (const v of f.choices) e.add(new Option(v, v));
        } else e.rows = 2;
        e.dataset.key = f.key;
        l.append(e);
      }
      if (!f.filled || f.blocked) missing++;
      $("fields").append(l);
    }
    $("start").disabled = false;
    say(
      r.page +
        "/27 · " +
        r.title +
        "\n" +
        missing +
        " 项待确认。已填字段不会被覆盖。",
    );
  }
  async function inspect() {
    pause();
    const mine = epoch;
    try {
      const r = await run({}, false, false);
      if (epoch === mine) draw(r);
    } catch {
      if (mine === epoch) say("请从原申请标签页重新打开连续填表。");
    }
  }
  $("refresh").onclick = inspect;
  $("stop").onclick = () => {
    pause();
    $("fields").replaceChildren();
    $("plan").value = "";
    say("已停止。已填写内容留在原页面。");
  };
  $("start").onclick = async () => {
    const mine = ++epoch;
    $("start").disabled = true;
    $("refresh").disabled = true;
    try {
      const plan = JSON.parse($("plan").value || "{}");
      if (!plan || Array.isArray(plan) || typeof plan !== "object")
        throw Error("请检查页面计划");
      const page = current.page;
      plan[page] = { title: current.title, answers: {}, reviewed: true };
      for (const e of $("fields").querySelectorAll("[data-key]"))
        if (e.value.trim()) plan[page].answers[e.dataset.key] = e.value.trim();
      for (const item of Object.values(plan)) {
        if (!item?.title || !item.answers || typeof item.answers !== "object")
          throw Error("请检查页面计划");
        for (const [k, v] of Object.entries(item.answers)) {
          if (typeof v !== "string" || !v.trim() || /^xx$/i.test(v.trim()))
            delete item.answers[k];
          else item.answers[k] = dateValue(k, v);
        }
      }
      const auto = $("next").checked;
      let expected = page,
        waiting = false,
        retries = 0,
        attempts = new Set();
      for (let count = 0; count < 160 && mine === epoch; count++) {
        let r;
        try {
          r = await run(plan, auto && !waiting, !waiting, expected);
        } catch {
          if (!waiting || ++retries > 10)
            throw Error("页面连接已中断，请检查当前页");
        }
        if (epoch !== mine) return;
        if (r?.stop && (!waiting || !r.message.startsWith("无法确认")))
          return draw(r);
        if (waiting) {
          if (r?.page === expected) {
            waiting = false;
            retries = 0;
            continue;
          }
          if (++retries > 12)
            throw Error("未确认翻页，未再次点击 Next。请检查页面。");
        } else if (r.clicked) {
          expected = r.page + 1;
          waiting = true;
          say("正在等待第 " + expected + " 页");
        } else if (r.changed) {
          const key = r.page + "|" + r.changed;
          if (attempts.has(key)) throw Error("网站未保留输入，已暂停");
          attempts.add(key);
          say("已填 " + r.changed);
        } else return draw(r);
        await new Promise((resolve) => setTimeout(resolve, 850));
      }
      if (mine === epoch) throw Error("已达本次操作上限");
    } catch (e) {
      if (mine === epoch) {
        pause();
        say(e instanceof SyntaxError ? "页面计划 JSON 格式有误" : e.message);
        $("start").disabled = false;
      }
    }
  };
  inspect();
}
