const profiles = {
  500: ["Student", "Confirmation of Enrolment code", "Policy number"],
  600: ["Visitor", "Purpose of visit", "Name of host"],
  485: [
    "Temporary Graduate",
    "Course name",
    "Education provider",
    "Policy number",
  ],
  482: [
    "Skills in Demand",
    "Name of sponsoring organisation",
    "Nominated occupation",
  ],
  820: ["Partner (temporary)", "Sponsor family name", "Sponsor given names"],
  801: ["Partner (permanent)", "Sponsor family name", "Sponsor given names"],
};
const dates = [
  "Date of birth",
  "Date of issue",
  "Date of expiry",
  "Passport issue date",
  "Passport expiry date",
  "Course start date",
  "Course end date",
];
const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
function formatDate(value) {
  const v = value.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  const text = /^(\d{1,2})\s+([a-z]{3})\s+(\d{4})$/i.exec(v);
  const d = Number(iso?.[3] ?? text?.[1]),
    y = Number(iso?.[1] ?? text?.[3]);
  const m = iso
    ? Number(iso[2]) - 1
    : months.findIndex(
        (name) => name.toLowerCase() === text?.[2].toLowerCase(),
      );
  if (!(
    y >= 1000 &&
    m >= 0 &&
    m < 12 &&
    d >= 1 &&
    d <= new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  ))
    throw Error("Invalid date. Use 05 Dec 2026 or 2026-12-05.");
  return String(d).padStart(2, "0") + " " + months[m] + " " + y;
}
const common = [
  ...dates,
  "Family name",
  "Given names",
  "Passport number",
  "Email address",
];
function parseDraft(s, visa) {
  if (!Object.hasOwn(profiles, visa)) throw Error("Select a visa.");
  let draft;
  try {
    draft = JSON.parse(
      s.trim().replace(/^`{3}(?:json)?\s*([\s\S]*?)\s*`{3}$/i, "$1"),
    );
  } catch {
    throw Error("Paste a valid JSON draft including subclass and fields.");
  }
  if (draft?.subclass !== visa)
    throw Error("Draft subclass must match the selected visa.");
  const keys = common.concat(profiles[visa].slice(1));
  const data = draft.fields;
  if (
    !data ||
    Array.isArray(data) ||
    typeof data !== "object" ||
    !Object.keys(data).length ||
    Object.entries(data).some(
      ([k, v]) =>
        !keys.includes(k) ||
        typeof v !== "string" ||
        !v.trim() ||
        /^xx$/i.test(v.trim()) ||
        v.length > 200 ||
        /[\r\n]/.test(v),
    )
  )
    throw Error(
      "Use a nonempty JSON object with supported fields and single-line text values.",
    );
  for (const key of dates)
    if (Object.hasOwn(data, key)) data[key] = formatDate(data[key]);
  return data;
}
// Chrome serialises this function into the isolated world. Keep it self-contained.
function scan(data, write, demo = false, token = "", advance = false) {
  const local = demo && location.protocol === "file:";
  if (!local && location.origin !== "https://online.immi.gov.au")
    throw Error("Wrong site");
  const root = local ? document.querySelector("fieldset") : document;
  const normal = (s) =>
    s
      .replace(/\s+/g, " ")
      .replace(/[ *:]+$/, "")
      .trim()
      .toLowerCase();
  const marker = Symbol.for("immi.review");
  const written = [];
  const rows = Object.entries(data).map(([key, value]) => {
    const matches = [...root.querySelectorAll("input")].filter(
      (i) =>
        i.getClientRects().length &&
        (!i.checkVisibility ||
          i.checkVisibility({
            visibilityProperty: true,
            opacityProperty: true,
          })) &&
        [...(i.labels || [])].some((l) => normal(l.innerText) === normal(key)),
    );
    if (!matches.length) return [key, "No visible label match"];
    if (matches.length !== 1) return [key, "Multiple matches — check manually"];
    const i = matches[0];
    if (
      !["text", "email"].includes(i.type) ||
      i.matches(":disabled") ||
      i.readOnly
    )
      return [key, "Unsupported or locked"];
    if (i.value) return [key, "Already filled — skipped"];
    if (i.maxLength >= 0 && value.length > i.maxLength)
      return [key, "Too long"];
    if (!write) {
      i[marker] = token;
      return [key, "Ready"];
    }
    if (token && i[marker] !== token)
      return [key, "Field changed — preview again"];
    delete i[marker];
    i.value = value;
    if (!i.validity.valid || i.value !== value) {
      i.value = "";
      return [key, "Invalid value"];
    }
    for (const e of ["input", "change"])
      i.dispatchEvent(new Event(e, { bubbles: true }));
    written.push([i, value]);
    return [
      key,
      i.isConnected && i.value === value
        ? "Entered — verify on page"
        : "Check manually",
    ];
  });
  if (!write || !advance) return rows;
  const stop = (reason) => [...rows, ["Next", reason]];
  if (
    !rows.length ||
    written.length !== rows.length ||
    written.some(
      ([i, v]) => !i.isConnected || i.value !== v || !i.validity.valid,
    )
  )
    return stop("Incomplete — review manually");
  const visible = (i) =>
    i.getClientRects().length &&
    (!i.checkVisibility ||
      i.checkVisibility({ visibilityProperty: true, opacityProperty: true }));
  const buttons = [
    ...root.querySelectorAll(
      'button,input[type="button"],input[type="submit"]',
    ),
  ].filter(
    (b) =>
      visible(b) &&
      normal(b.tagName === "INPUT" ? b.value : b.innerText) === "next",
  );
  const next = buttons[0];
  if (buttons.length !== 1 || next.matches(':disabled,[aria-disabled="true"]'))
    return stop("No unique enabled Next button");
  if (!local) {
    if (!next.form || written.some(([i]) => i.form !== next.form))
      return stop("Check form manually");
    if (
      [
        ...document.querySelectorAll("h1,h2,legend,button,input[type=submit]"),
      ].some(
        (n) =>
          visible(n) &&
          /\b(declarations?|payment|pay|lodge|submit|sign|review application)\b/i.test(
            n.innerText || n.value || "",
          ),
      )
    )
      return stop("Manual review required");
  }
  if (
    [
      ...root.querySelectorAll(":invalid,[aria-invalid=true],[role=alert]"),
    ].some(visible)
  )
    return stop("Check validation errors");
  next.click();
  return stop("Next clicked — verify the new page");
}
if (typeof module !== "undefined")
  module.exports = { parseDraft, scan, profiles, formatDate };
else {
  const el = (s) => document.querySelector(s),
    box = el("#results"),
    fill = el("#fill"),
    status = el("#status"),
    visa = el("#manual select"),
    input = el("#manual textarea");
  const demo = location.protocol === "file:";
  if (!demo) {
    el("#multi").hidden = false;
    el("#direct").hidden = el("#cancelRun").hidden = false;
    for (const name of ["direct", "cancelRun"])
      el("#" + name).onclick = async () => {
        const [tab] = await chrome.tabs.query({
          active: true,
          currentWindow: true,
        });
        if (!tab?.url?.startsWith("https://online.immi.gov.au/elp/")) {
          el("#directStatus").textContent = "请打开 47SP 申请";
          return;
        }
        let payload = null;
        if (name === "direct") {
          el("#direct").disabled = true;
          el("#directStatus").textContent = "正在核对材料…";
          try {
            if (await window.caseAgent.prepare())
              payload = window.caseAgent.exportCase();
          } catch (e) {
            el("#directStatus").textContent = e.message;
            return;
          } finally {
            el("#direct").disabled = false;
          }
        } else window.caseAgent.clear();
        const result = await chrome.runtime.sendMessage({
          name,
          tabId: tab.id,
          payload,
          advance: el("#auto").checked,
        });
        el("#directStatus").textContent = result;
      };
    chrome.runtime.onMessage.addListener((m) => {
      if (m.status) el("#directStatus").textContent = m.status;
    });

    el("#autoLabel").hidden = false;
  } else el("#manual").open = true;
  let revision = 0;
  function clear() {
    revision++;
    box.replaceChildren();
    fill.hidden = true;
    fill.disabled = true;
    fill.onclick = null;
    status.textContent = "";
  }
  function setup() {
    clear();
    const id = visa.value,
      extra = profiles[id].slice(1);
    input.value = "";
    el("#advance").checked = demo;
    el("#preview").disabled = false;
    el("small").textContent = common.concat(extra).join(", ");
    input.placeholder = JSON.stringify({
      subclass: id,
      fields: { "Family name": "EXAMPLE" },
    });
    if (!demo) return;
    const fields = {
      "Family name": "EXAMPLE",
      "Given names": "Alex",
      "Date of birth": "2000-12-05",
      "Email address": "alex@example.com",
      [extra[0]]: "Demo only",
    };
    input.value = JSON.stringify({ subclass: id, fields }, null, 2);
    const form = el("fieldset");
    form.hidden = false;
    form.querySelector("legend").textContent = "1 / 2 · Applicant details";
    form.replaceChildren(form.querySelector("legend"));
    for (const key of Object.keys(fields)) {
      const label = document.createElement("label"),
        field = document.createElement("input");
      field.type = key === "Email address" ? "email" : "text";
      if (field.type === "email") field.value = "existing@example.com";
      if (field.type === "text") field.required = true;
      label.append(key, field);
      form.append(label);
    }
    const next = document.createElement("button");
    next.type = "button";
    next.textContent = "Next";
    next.onclick = () => {
      if (form.querySelector(":invalid")) return;
      const values = [...form.querySelectorAll("input")].map(
        (i) => i.labels[0].textContent + " · " + i.value,
      );
      form.replaceChildren(form.querySelector("legend"));
      form.querySelector("legend").textContent = "2 / 2 · Review";
      const summary = document.createElement("p");
      summary.textContent = values.join("\n");
      form.append(summary);
      clear();
      el("#preview").disabled = true;
      status.textContent = "已到第二页，请核对日期。演示不会提交。";
    };
    form.append(next);
  }
  if (demo) {
    el("#mode").textContent = "OFFLINE DEMO · 本地演示";
    el("#guide").textContent =
      "仅使用虚构资料。点击 Check page，勾选全部可选字段后点击 Fill selected fields，在下方查看结果。已有邮箱会保留。";
    el("#restart").hidden = false;
    el("#restart").onclick = setup;
  }
  for (const [id, [name]] of Object.entries(profiles))
    visa.add(new Option(id + " · " + name, id));
  visa.value = "500";
  visa.onchange = setup;
  input.oninput = clear;
  setup();
  el("#preview").onclick = async () => {
    clear();
    const request = revision;
    try {
      const data = parseDraft(input.value, visa.value);
      const token = crypto.randomUUID();
      let tab, documentId;
      if (!demo) {
        [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (
          !tab?.url ||
          new URL(tab.url).origin !== "https://online.immi.gov.au"
        )
          throw Error(
            "Open the ImmiAccount form. For an offline demo, open review.html directly.",
          );
      }
      async function run(values, write) {
        const advance = write && el("#advance").checked;
        if (demo) return scan(values, write, true, token, advance);
        const target = { tabId: tab.id };
        if (write) target.documentIds = [documentId];
        const [r] = await chrome.scripting.executeScript({
          target,
          func: scan,
          args: [values, write, false, token, advance],
        });
        if (!r?.documentId || !r.result)
          throw Error("Cannot inspect form. Check the tab and preview again.");
        documentId = r.documentId;
        return r.result;
      }
      const rows = await run(data, false);
      if (request !== revision) return;
      for (const [k, state] of rows) {
        const l = document.createElement("label"),
          c = document.createElement("input");
        c.type = "checkbox";
        c.value = k;
        c.disabled = state !== "Ready";
        c.onchange = () => (fill.disabled = !box.querySelector(":checked"));
        l.append(c, k + " · " + data[k] + " · " + state);
        box.append(l);
      }
      fill.hidden = !rows.some(([, state]) => state === "Ready");
      if (fill.hidden)
        status.textContent = "No fields available. Check the page and labels.";
      fill.onclick = async () => {
        const selected = [...box.querySelectorAll(":checked")].map((c) => [
          c.value,
          data[c.value],
        ]);
        if (!selected.length || request !== revision) return;
        if (
          el("#advance").checked &&
          selected.length !== rows.filter(([, v]) => v === "Ready").length
        ) {
          status.textContent =
            "Select all ready fields or untick automatic Next.";
          return;
        }
        clear();
        const writing = revision;
        try {
          const out = await run(Object.fromEntries(selected), true);
          if (writing === revision)
            status.textContent = out.map((row) => row.join(" · ")).join("\n");
        } catch {
          if (writing === revision)
            status.textContent =
              "Page changed or inaccessible. Check the form before retrying.";
        }
      };
    } catch (e) {
      if (request === revision) status.textContent = e.message;
    }
  };
}
