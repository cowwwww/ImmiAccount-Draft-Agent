importScripts("runner.js", "agent.js", "flow.js", "paste.js");
const jobs = new Map();
async function execute(tabId, job) {
  const live = () => jobs.get(tabId) === job;
  const inject = async (func, args) => {
    if (!live()) throw Error("已停止");
    const [r] = await chrome.scripting.executeScript({
      target: { tabId },
      func,
      args,
    });
    if (!r?.result) throw Error("页面无法读取");
    return r.result;
  };
  const display = async (message, done = false) => {
    if (!live()) return;
    chrome.runtime.sendMessage({ status: message, tabId }).catch(() => {});
    await chrome.action
      .setBadgeText({ tabId, text: done ? "查看" : "…" })
      .catch(() => {});
    await inject(
      (message, done) => {
        let box = document.querySelector("[data-immi-agent-status]");
        if (!box) {
          box = document.createElement("div");
          box.dataset.immiAgentStatus = "1";
          box.style.cssText =
            "position:fixed;top:12px;right:16px;z-index:2147483647;max-width:340px;max-height:32vh;overflow:auto;background:#10394a;color:white;font:14px/1.6 system-ui;padding:12px 16px;border-radius:12px;white-space:pre-line;box-shadow:0 4px 20px #0003;cursor:pointer";
          box.onclick = () => box.remove();
          document.body.append(box);
        }
        box.style.maxWidth = "min(260px,40vw)";
        box.style.maxHeight = "72px";
        box.style.font = "12px/1.4 system-ui";
        box.style.padding = "6px 10px";
        box.textContent =
          "Immi · " +
          (done && message.includes("本次共填写")
            ? message.match(/本次共填写 \d+ 项/)[0] +
              " · " +
              message.match(/待核对 \d+ 项/)[0]
            : message) +
          " ×";
        return true;
      },
      [message, done],
    ).catch(() => {});
  };
  try {
    const read = () => inject(step, [job.trn || null, {}, false, false, 0]);
    let r = await read();
    if (r.stop) throw Error(r.message);
    if (r.special) throw Error("已进入 " + r.title + "，打开插件查看本页辅助");
    if (job.page && (job.page !== r.page || job.title !== r.title))
      throw Error("页面已变更");
    job.trn = r.trn;
    const supplied = job.payload;
    let identity = supplied?.identity || {};
    let context = {},
      sponsorIdentity,
      sponsorAddress;
    let docs = supplied?.docs || [];
    if (!supplied) {
      await display("正在核对草稿编号与本地资料");
      const res = await chrome.runtime.sendNativeMessage("com.immi.draft", {
        op: "case",
        page: r.page,
        trn: job.trn,
      });
      if (res.value?.unbound)
        throw Error("草稿编号与本地案件未绑定，未填写。请核对案件后选择材料");
      if (
        !res.ok ||
        !Array.isArray(res.value?.excerpts) ||
        (r.page === 3 && !res.value?.identity?.["Passport number"])
      )
        throw Error(res.error || "未找到本机案件配置，请选择材料");
      identity = res.value.identity;
      context = res.value.context || {};
      docs = res.value.excerpts;
    }
    const changed = [],
      asked = new Set(),
      expectedValues = new Map();
    let page = r.page,
      title = r.title,
      original = r.fields.filter((f) => f.filled).length,
      answers = Object.create(null);
    for (let round = 0; round < 180 && live(); round++) {
      r = await read();
      if (r.stop) throw Error(r.message);
      if (r.special)
        throw Error("已进入 " + r.title + "，打开插件查看本页辅助");
      if (r.page !== page || r.title !== title)
        throw Error("页面已变化，请核对");
      const primary = page === 3 && title === "Primary applicant";
      if (page === 2 && title === "Application context")
        answers = contextAnswers(r.fields, context);
      if (primary && !supplied) {
        const check = await inject(step, [
          job.trn,
          {
            3: { title, answers: {}, identity, verifyOnly: true, bound: true },
          },
          false,
          true,
          3,
        ]);
        if (check.stop || check.page !== 3)
          throw Error(check.message || "页面已变更");
      }
      const sponsor =
        title === "Sponsor" &&
        r.fields.some((f) => f.key === "Does this sponsor have a passport?");
      if (sponsor && !sponsorIdentity) {
        await display("本机正在核验担保人护照");
        const res = await chrome.runtime.sendNativeMessage("com.immi.draft", {
          op: "case",
          trn: job.trn,
          page,
          sponsor: true,
        });
        if (!res.ok || !res.value?.sponsor?.["Passport number"])
          throw Error("本机担保人护照未配置或校验失败，已暂停");
        sponsorIdentity = res.value.sponsor;
      }
      if (sponsor)
        Object.assign(
          answers,
          sponsorAnswers(r.fields, sponsorIdentity.confirmed),
        );
      const contact = /^Sponsor['’]s contact details$/i.test(title);
      if (contact && !sponsorAddress) {
        await display("本机正在核对担保人驾照地址");
        const res = await chrome.runtime.sendNativeMessage("com.immi.draft", {
          op: "case",
          trn: job.trn,
          page,
          contact: true,
        });
        if (!res.ok || !res.value?.address?.Address)
          throw Error("缺少可核验的担保人驾照地址");
        sponsorAddress = res.value.address;
      }
      const person = contact
        ? sponsorAddress
        : sponsor
          ? sponsorIdentity
          : identity;
      if (primary || sponsor || contact)
        for (const f of r.fields) {
          if (f.key === "confirmed" || !Object.hasOwn(person, f.key)) continue;
          let v = person[f.key];
          if (v === "AUS") {
            const options = f.choices.filter((c) =>
              /^(?:AUS - AUSTRALIA[N]?|AUSTRALIA[N]? - AUS|AUSTRALIA[N]?|AUSTRALIA[N]? \(AUS\))$/i.test(
                c,
              ),
            );
            if (options.length !== 1) continue;
            v = options[0];
          }
          if (f.key === "Place of issue" && f.choices.length) {
            const matches = f.choices.filter((c) =>
              [
                v,
                v + " SHENG",
                v + " PROVINCE",
                v + " - CHINA",
                v + ", CHINA",
              ].includes(c.toUpperCase()),
            );
            if (matches.length !== 1) continue;
            v = matches[0];
          }
          if (v === "CHN" || v === "CHINA") {
            const matches = f.choices.filter((c) =>
              v === "CHN"
                ? /\bCHN\b/i.test(c) && /\bChina\b/i.test(c)
                : /^CHINA(?:, PEOPLE.S REPUBLIC OF)?$/i.test(c),
            );
            if (matches.length !== 1) continue;
            v = matches[0];
          }
          answers[f.key] = v;
        }
      const remaining = r.fields.filter(
        (f) =>
          !f.filled &&
          !f.blocked &&
          !Object.hasOwn(answers, f.key) &&
          !asked.has(page + "|" + f.key) &&
          !/passport number|date of birth|declaration|consent|health|character|signature|criminal/i.test(
            f.key,
          ),
      );
      if (
        !contact &&
        !sponsor &&
        page !== 2 &&
        docs.length &&
        remaining.length
      ) {
        for (const f of remaining) asked.add(page + "|" + f.key);
        await display("OpenAI 正在匹配第 " + page + " 页的材料依据");
        const response = await chrome.runtime.sendNativeMessage(
          "com.immi.draft",
          {
            op: "answer",
            applicant: supplied?.applicant || "Primary applicant",
            documents: docs,
            page: title,
            fields: remaining,
          },
        );
        if (!response.ok) {
          await display("OpenAI 暂不可用，继续本机校验");
          continue;
        }
        const good = evidence(remaining, docs, response.value);
        for (const [k, v] of Object.entries(good)) {
          try {
            answers[k] = dateValue(k, v.value);
          } catch {}
        }
        continue;
      }
      if (
        [...expectedValues.keys()].some(
          (k) => !r.fields.some((f) => f.key === k && f.filled),
        )
      )
        throw Error("网站未保留输入，请核对");
      const item = {
        title,
        answers,
        bound: sponsor || !supplied,
        identity: sponsor
          ? sponsorIdentity
          : primary && !supplied
            ? identity
            : null,
      };
      const result = await inject(step, [
        job.trn,
        { [page]: item },
        job.advance && Object.keys(answers).length > 0,
        true,
        page,
      ]);
      if (result.stop) throw Error(result.message);
      if (result.clicked) {
        let next;
        for (let i = 0; i < 15 && live(); i++) {
          await new Promise((resolve) => setTimeout(resolve, 850));
          try {
            next = await read();
          } catch {
            continue;
          }
          if (next.stop && !next.message.startsWith("无法确认"))
            throw Error(next.message);
          if (next.special && next.title !== title) {
            await display(
              "已进入 " + next.title + "，打开插件查看本页辅助",
              true,
            );
            return;
          }
          if (next.page === page + 1) break;
        }
        if (next?.page !== page + 1) throw Error("未确认翻页，未再次点击 Next");
        title = next.title;
        page = next.page;
        answers = Object.create(null);
        expectedValues.clear();
        original = next.fields.filter((f) => f.filled).length;
        await display("已进入第 " + page + " 页");
        continue;
      }
      if (!result.changed) {
        const missing = result.fields.filter((f) => !f.filled || f.blocked);
        await inject(
          (keys) => {
            for (const n of document.querySelectorAll("input,textarea")) {
              if (n.value || n.type === "radio") continue;
              const label =
                n.labels?.[0]?.innerText?.trim().replace(/[ *:]+$/, "") ||
                n.getAttribute("aria-label");
              if (
                keys.includes(label) &&
                !n.placeholder &&
                ["text", "tel", "email", "textarea"].includes(n.type)
              )
                n.placeholder = "XX · 待核对";
            }
            return true;
          },
          [missing.map((f) => f.key)],
        );
        await display(
          (contact
            ? "已读取担保人驾照地址，请核对是否仍为现住址"
            : sponsor
              ? "本机担保人护照已核验"
              : supplied
                ? "已读取本次选择的材料"
                : "已复用本机案件 · 核准摘录 " + docs.length + " 条") +
            "\n第 " +
            page +
            " 页 · 页面原有 " +
            original +
            " 项（未验证保存）\n已回读 " +
            result.fields
              .filter((f) => f.filled && Object.hasOwn(answers, f.key))
              .map((f) => f.key)
              .join("、") +
            "\n" +
            "本次共填写 " +
            changed.length +
            " 项 · " +
            changed.slice(-7).join("、") +
            "\nXX 待核对 " +
            missing.length +
            " 项\n" +
            missing.map((f) => f.key).join(" · ") +
            (result.hasAlerts ? "\n请核对门户提示，自动翻页已暂停" : ""),
          true,
        );
        return;
      }
      expectedValues.set(result.changed, answers[result.changed]);
      changed.push(result.changed);
      await display("已写入 " + result.changed);
      await new Promise((r) => setTimeout(r, 850));
    }
    if (live()) throw Error("已达到本次处理上限");
  } catch (e) {
    await display(e.message.slice(0, 145), true);
  } finally {
    if (live()) jobs.delete(tabId);
  }
}
chrome.runtime.onMessage.addListener((m, s, send) => {
  if (
    ![
      chrome.runtime.getURL("popup.html"),
      chrome.runtime.getURL("review.html"),
    ].includes(s.url) ||
    !Number.isInteger(m.tabId)
  )
    return;
  if (m.name === "cancelRun") {
    jobs.get(m.tabId)?.port?.disconnect();
    jobs.delete(m.tabId);
    send("已停止");
    return;
  }
  if (jobs.has(m.tabId)) {
    send("正在运行，请稍候");
    return;
  }
  if (m.name === "choose") {
    const port = chrome.runtime.connectNative("com.immi.draft");
    const job = { port };
    jobs.set(m.tabId, job);
    let done = false;
    const finish = (msg) => {
      if (done) return;
      done = true;
      if (jobs.get(m.tabId) === job) jobs.delete(m.tabId);
      send(msg);
      port.disconnect();
    };
    port.onMessage.addListener((r) => {
      if (r.progress) {
        chrome.runtime
          .sendMessage({
            tabId: m.tabId,
            status: "本机扫描第 " + r.progress + " 个文件",
          })
          .catch(() => {});
        return;
      }
      finish(r.ok ? (r.value.cancelled ? "已取消" : "扫描完成") : r.error);
    });
    port.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      finish("扫描中断");
    });
    port.postMessage({ op: "choose", trn: m.trn });
    return true;
  }
  if (m.name === "apply") {
    const job = {};
    jobs.set(m.tabId, job);
    applyPlan(m, job)
      .then(send, (e) => send(e.message))
      .finally(() => {
        if (jobs.get(m.tabId) === job) jobs.delete(m.tabId);
      });
    return true;
  }
  if (m.name !== "direct") return;
  const job = {
    trn: m.trn,
    page: m.page,
    title: m.title,
    payload: m.payload,
    advance: m.advance === true,
  };
  jobs.set(m.tabId, job);
  send("已在原页面启动，可关闭弹窗");
  execute(m.tabId, job);
});
