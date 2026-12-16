// Operations run in the extension worker so closing the popup does not cancel a row.
async function applyPlan(m, job) {
  const live = () => jobs.get(m.tabId) === job;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const inspect = async (
    title,
    answers = {},
    action = "",
    advance = false,
    verifyOnly = false,
  ) => {
    if (!live()) throw Error("已停止");
    const page = m.page;
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: m.tabId },
      func: step,
      args: [
        m.trn,
        title ? { [page]: { title, answers, action, verifyOnly } } : {},
        advance,
        !!title,
        page,
      ],
    });
    const r = res?.result;
    if (!r || r.stop) throw Error(r?.message || "页面暂不可读");
    return r;
  };
  const requirePage = async (title) => {
    const r = await inspect();
    if (r.page !== m.page || r.title !== title)
      throw Error("页面已变更，请重新识别");
    return r;
  };
  const transition = async (predicate) => {
    for (let i = 0; i < 18 && live(); i++) {
      await wait(550);
      let r;
      try {
        r = await inspect();
      } catch {
        continue;
      }
      if (predicate(r)) return r;
    }
    throw Error("未确认页面变化，已停止，未重复点击");
  };
  let changes = 0,
    count = 0;
  const fill = async (title, source, strict = false) => {
    const attempted = new Set();
    for (let i = 0; i < 120; i++) {
      const r = await requirePage(title);
      if (m.raw && !strict && title === m.title) {
        const extra = pastedAnswers(m.raw, r.fields).answers;
        for (const [k, v] of Object.entries(extra))
          if (!Object.hasOwn(source, k)) source[k] = v;
      }
      const answers = Object.create(null);
      for (const [k, v] of Object.entries(source)) {
        const f = r.fields.find((x) => x.key === k);
        if (!f) continue;
        const value = f.choices.length
          ? f.choices.find((x) => x.toLowerCase() === v.toLowerCase())
          : v;
        if (value) answers[k] = value;
      }
      for (const k of attempted)
        if (!r.fields.some((f) => f.key === k && f.filled))
          throw Error("网站未保留 " + k);
      const check = await inspect(title, answers, "", false, true);
      if (check.page !== m.page || check.title !== title)
        throw Error("页面已变更");
      const result = await inspect(title, answers);
      if (result.page !== m.page || result.title !== title)
        throw Error("页面已变更");
      if (result.changed) {
        if (attempted.has(result.changed)) throw Error("网站未保留输入");
        attempted.add(result.changed);
        changes++;
        await wait(650);
        continue;
      }
      if (
        Object.keys(source).some(
          (k) =>
            !answers[k] ||
            !result.fields.some((f) => f.key === k && f.filled && !f.blocked),
        )
      )
        throw Error("部分答案未匹配，请核对当前页");
      if (
        strict &&
        (result.hasAlerts || result.fields.some((f) => f.blocked || !f.filled))
      )
        throw Error("成员有新增必填项或提示，请核对");
      return result;
    }
    throw Error("到达填写上限");
  };
  try {
    const list = await requirePage(m.title);
    if (m.members?.length) {
      if (!/immediate family members$/i.test(list.title))
        throw Error("请在家庭成员列表页开始");
      const present = (r, row) =>
        r.rows?.some((x) =>
          [row["Family name"], row["Given names"]].every((v) =>
            x.includes(v.toLowerCase()),
          ),
        );
      if (m.members.some((row) => present(list, row)))
        throw Error("名单中可能已有同名成员，请移除重复行");
      const questions = list.fields.filter((f) =>
        /parents, siblings or children/i.test(f.key),
      );
      if (questions.length !== 1) throw Error("未找到家庭成员问题");
      await fill(m.title, { [questions[0].key]: "Yes" });
      for (const row of m.members) {
        const before = await requirePage(m.title);
        if (present(before, row)) throw Error("可能重复，已停止");
        await inspect(m.title, {}, "Add");
        const form = await transition(
          (r) =>
            r.page === m.page &&
            /^(?:(?:Sponsor|Applicant)['’]s )?Immediate family member$/i.test(
              r.title,
            ),
        );
        if (
          form.fields.some(
            (f) => f.filled && /Family name|Given names/.test(f.key),
          )
        )
          throw Error("不是空白成员表单");
        await fill(form.title, row, true);
        await inspect(form.title, {}, "Confirm");
        await transition(
          (r) =>
            r.page === m.page &&
            r.title === m.title &&
            present(r, row) &&
            (r.rows?.length || 0) > (before.rows?.length || 0),
        );
        count++;
      }
    } else await fill(m.title, m.answers);
    const msg = m.members?.length
      ? "已核对 " + count + " 位成员"
      : "本页回读 " + changes + " 项";
    if (m.advance) {
      const current = await requirePage(m.title);
      if (current.fields.some((f) => !f.filled || f.blocked))
        return msg + " · 有空白项，暂停翻页";
      const next = await inspect(
        m.title,
        m.members?.length
          ? {
              [list.fields.find((f) =>
                /parents, siblings or children/i.test(f.key),
              ).key]: "Yes",
            }
          : m.answers,
        "",
        true,
      );
      if (next.clicked) {
        const landed = await transition(
          (r) => r.page === m.page + 1 || (r.special && r.title !== m.title),
        );
        if (landed.special)
          return msg + " · 已进入 " + landed.title + "，请查看辅助提示";
        return msg + " · 已进入下一页";
      }
    }
    return msg + " · 未翻页";
  } catch (e) {
    return (
      (m.members
        ? "已确认 " + count + " 位成员 · "
        : "已尝试填写 " + changes + " 项 · ") + e.message
    );
  }
}
