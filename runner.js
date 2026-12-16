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
  const page = Number(body.match(/(?:^|\s)(\d+)\s*\/\s*27(?:\s|$)/)?.[1] || 0);
  const member = all("h1,h2").find((n) =>
    /^(?:(?:Sponsor|Applicant)['’]s )?Immediate family member$/i.test(text(n)),
  );
  const title = text(member || all("h2")[0] || all("h1")[0]);
  const stop = (message) => ({ message, stop: true });
  if (
    location.origin !== "https://online.immi.gov.au" ||
    !location.pathname.startsWith("/elp/")
  )
    return stop("已离开申请页");
  if (!trn || !title) return stop("无法确认申请编号或页面标题");
  if (caseId && trn !== caseId) return stop("申请已变化，请关闭本窗口");
  const headings = all("h1,h2,h3,legend").map(text);
  const heading = headings.join(" ");
  const mainHeading = all("h1,h2").map(text).join(" ");
  if (/\b(payment|pay now|credit card|make a payment)\b/i.test(heading))
    return stop("付款请本人办理");
  const special = /^(?:review|check your answers|application summary)\b/i.test(
    title,
  )
    ? "review"
    : /\b(attach documents?|attachments?|upload(?: documents?)?)\b/i.test(
          mainHeading,
        ) || all("input[type=file]").length
      ? "upload"
      : /\b(terms (?:and|&) conditions|accept terms)\b/i.test(mainHeading) ||
          page === 1
        ? "terms"
        : /\b(declarations?|consent|signature)\b/i.test(mainHeading)
          ? "declaration"
          : /\b(review|check your answers|application summary)\b/i.test(
                mainHeading,
              )
            ? "review"
            : page === 27 ||
                all("button,input[type=submit]").some((n) =>
                  /^(pay|lodge|submit|sign|submit application)$/i.test(
                    text(n) || n.value,
                  ),
                )
              ? "final"
              : "";
  if (
    !special &&
    (!page ||
      page < 2 ||
      page >= 27 ||
      !body.includes("Application for migration to Australia by a partner"))
  )
    return stop("请打开 47SP 申请");
  const result = { trn, page, title, fields: [], special };
  if (special) {
    result.flags = all("td,dd,[aria-invalid=true],.error,[role=alert],span,p")
      .filter(
        (n) =>
          n.matches("[aria-invalid=true],.error,[role=alert]") ||
          /^(xx+|tbc|unknown|required field|not provided|not answered)$/i.test(
            text(n),
          ),
      )
      .map(
        (n) =>
          text(n.closest("tr")?.querySelector("th,td")) ||
          text(n) ||
          "请检查标红项",
      )
      .slice(0, 20);
    if (special === "upload")
      result.categories = [
        ...new Set(
          all("h2,h3,h4,legend,th,td,button,a,summary,option")
            .map(text)
            .filter(
              (x) =>
                x.length < 130 &&
                /passport|identity|birth|marriage|relationship|police|character|divorce|citizenship|licen[cs]e|residence|financial|travel document/i.test(
                  x,
                ),
            ),
        ),
      ].slice(0, 40);
    if (special === "review" || special === "final") return result;
  }
  const data = plan?.[page];
  const valid = write && page === expected && data?.title === title;
  if (special && data?.action) return stop("请核对页面");
  if (data?.action && valid) {
    const isList = /immediate family members$/i.test(title);
    if (!(
      (isList && data.action === "Add") ||
      (member && data.action === "Confirm")
    ))
      return stop("家庭成员页面不匹配");
    if (
      all("[role=alert],.error,[aria-invalid=true]").length ||
      (member && all(":invalid").length)
    )
      return stop("请核对家庭成员页提示");
    const candidates = all(
      "button,input[type=button],input[type=submit],a",
    ).filter(
      (b) =>
        !b.matches(":disabled,[aria-disabled=true]") &&
        (text(b) || b.value) === data.action,
    );
    if (candidates.length !== 1) return stop("未找到唯一的 " + data.action);
    candidates[0].click();
    return { ...result, action: data.action };
  }
  if (/immediate family members$/i.test(title))
    result.rows = all("tbody tr,[role=row]")
      .map((n) => text(n).toLowerCase())
      .filter(Boolean);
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
    return special ? result : stop("未找到唯一表单，请人工检查");
  let pending = false,
    conflict = false;
  for (const { key, n, nodes, radio, choices, filled } of entries) {
    const blocked =
      !key ||
      (special &&
        (!/^(?:text|textarea|email|tel|select-one)$/.test(n.type) ||
          /confirm|certify|accept|understand|declare|acknowledge|authori[sz]|signed|terms|undertake|attest|consent/i.test(
            key + " " + text(n.closest("fieldset")?.querySelector("legend")),
          ))) ||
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
    if (filled && v && norm(v).toLowerCase() !== norm(current).toLowerCase())
      conflict = true;
    if (
      !filled ||
      blocked ||
      (!radio && /^(?:xx+|tbc|unknown)$/i.test(norm(current)))
    )
      pending = true;
    if (n.type !== "textarea" && typeof v === "string" && /[\n\r]/.test(v))
      return stop("单行字段不能包含多行答案");
    result.fields.push({
      key: key || "未识别字段",
      choices,
      filled,
      blocked,
      multiline: n.type === "textarea",
    });
  }
  if (!valid) return result;
  if (data.identity && (page === 3 || title === "Sponsor")) {
    for (const name of ["Family name", "Given names"]) {
      const e = entries.find((x) => x.key === name);
      if (
        !e ||
        (!e.filled
          ? !data.bound
          : norm(e.n.value).toUpperCase() !== data.identity[name])
      )
        return stop("姓名不符或为空，暂停");
    }
  }
  if (conflict) return stop("已有答案与计划不符，已保留原值");
  const hasAlerts = all("[aria-invalid=true],[role=alert],.error").some(
    (n) => text(n) || n.matches("[aria-invalid=true]"),
  );
  result.hasAlerts = hasAlerts;
  if (data.verifyOnly) return result;
  for (const [
    idx,
    { key, n, nodes, radio, choices, filled },
  ] of entries.entries()) {
    const v = Object.hasOwn(data.answers, key) ? data.answers[key] : null;
    if (
      filled ||
      result.fields[idx].blocked ||
      (n.matches("[aria-invalid=true]") && !radio) ||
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
  if (special || hasAlerts) return result;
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

function contextAnswers(fields, context) {
  const answers = Object.create(null);
  for (const { key, choices, blocked } of fields) {
    if (blocked) continue;
    const question = key.trim().replace(/:$/, "");
    let value;
    if (
      question === "Is the applicant currently outside Australia?" &&
      ["Yes", "No"].includes(context.outside)
    )
      value = context.outside;
    if (
      question ===
        "Select the type of partner visa the applicant is applying for" &&
      context.visa === "820/801"
    )
      value =
        "Partner visa (Temporary) subclass 820 and Partner visa (Permanent) subclass 801";
    if (
      /^Did the applicant (?:arrive in|enter) Australia on a Prospective Marriage visa(?: \(subclass 300\))?\?$/i.test(
        question,
      ) &&
      ["Yes", "No"].includes(context.entry300)
    )
      value = context.entry300;
    if (value && choices.filter((x) => x === value).length === 1)
      answers[key] = value;
  }
  return answers;
}
if (typeof module !== "undefined")
  module.exports.contextAnswers = contextAnswers;

function sponsorAnswers(fields, confirmed = {}) {
  const questions = {
    otherNames:
      "Is this sponsor currently, or have they ever been known by any other names?",
    otherCitizenship: "Is this sponsor a citizen of any other country?",
    citizenByBirth: "Is this sponsor an Australian citizen by birth?",
    otherPassports: "Does this sponsor have other current passports?",
    otherIdentity: "Does this sponsor have other identity documents?",
    parentVisa:
      "Has this sponsor ever been granted a contributory parent category visa?",
    visa204: "Has this sponsor ever held a Woman at Risk (204) visa?",
  };
  const result = Object.create(null);
  for (const [id, key] of Object.entries(questions)) {
    const value = confirmed[id];
    const matches = fields.filter((f) => f.key === key);
    if (
      matches.length !== 1 ||
      matches[0].blocked ||
      !["Yes", "No"].includes(value)
    )
      continue;
    const choices = matches[0].choices;
    if (
      choices.length === 2 &&
      choices.includes("Yes") &&
      choices.includes("No")
    )
      result[key] = value;
  }
  return result;
}
if (typeof module !== "undefined")
  module.exports.sponsorAnswers = sponsorAnswers;
