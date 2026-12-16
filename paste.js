if (typeof module !== "undefined")
  var dateValue = require("./runner").dateValue;
function pastedAnswers(raw, fields, target = "") {
  const norm = (x) =>
    x
      .trim()
      .replace(/^[#>*•\s-]+/, "")
      .replace(/^(?:\d+|[A-Z])[.)]\s+/i, "")
      .replace(/\*\*/g, "")
      .replace(/[?:：？.\s]+$/, "")
      .replace(/\s+/g, " ")
      .toLowerCase();
  const lookup = (k) => {
    const matches = fields.filter((f) => norm(f.key) === norm(k));
    return matches.length === 1 ? matches[0] : null;
  };
  const answers = Object.create(null),
    seen = new Set(),
    skip = new Set();
  function add(k, v) {
    const f = lookup(k);
    v = v.trim();
    if (
      !f ||
      f.blocked ||
      f.filled ||
      !v ||
      /^(?:xx+|tbc|unknown|待确认|待核对)$|\bTBC\b/i.test(v)
    ) {
      skip.add(k);
      return;
    }
    if (seen.has(f.key)) {
      delete answers[f.key];
      skip.add(f.key);
      return;
    }
    seen.add(f.key);
    if (!f.multiline && v.includes("\n")) {
      skip.add(k);
      return;
    }
    if (f.choices.length) {
      const value = { 是: "Yes", 否: "No" }[v] || v;
      const choices = f.choices.filter(
        (c) => c.toLowerCase() === value.toLowerCase(),
      );
      if (choices.length !== 1) {
        skip.add(k);
        return;
      }
      v = choices[0];
    }
    if (/^(?:date\b|.*\bdate$)/i.test(f.key) && !v.includes("\n")) {
      try {
        v = dateValue(
          f.key,
          v.replace(
            /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/,
            (_, d, m, y) =>
              y + "-" + m.padStart(2, "0") + "-" + d.padStart(2, "0"),
          ),
        );
      } catch {
        skip.add(k);
        return;
      }
    }
    answers[f.key] = v;
  }
  if (target) add(target, raw);
  else if (raw.trim().startsWith("{")) {
    try {
      for (const [k, v] of Object.entries(JSON.parse(raw)))
        if (typeof v === "string") add(k, v);
    } catch {
      skip.add("JSON");
    }
  } else {
    let key = "",
      lines = [];
    const flush = () => {
      if (key) add(key, lines.join("\n"));
      key = "";
      lines = [];
    };
    for (const line of raw.replace(/\r\n?/g, "\n").split("\n")) {
      const clean = line.trim().replace(/\*\*/g, "");
      if (!clean) {
        if (key) lines.push("");
        continue;
      }
      if (/^\|?[\s:|-]+\|$/.test(clean)) continue;
      const pair = clean
        .replace(/^\||\|$/g, "")
        .split(/\t+|\s*\|\s*|[:：]|(?<=[?？])\s+/);
      if (lookup(clean)) {
        flush();
        key = lookup(clean).key;
        continue;
      }
      if (pair.length > 1 && lookup(pair[0])) {
        flush();
        key = lookup(pair[0]).key;
        const rest = clean
          .replace(/^\||\|$/g, "")
          .slice(pair[0].length)
          .replace(/^\s*[:：|\t]?\s*/, "");
        if (rest) lines.push(rest);
        continue;
      }
      if (/^[^:：\t|]{1,90}[:：\t|]|^\||\?$/.test(clean)) {
        flush();
        skip.add(clean);
        continue;
      }
      if (key) lines.push(line.trim());
      else skip.add(clean);
    }
    flush();
  }
  return { answers, skipped: skip.size };
}
if (typeof module !== "undefined") module.exports = { pastedAnswers };
function familyRecords(raw) {
  const rows = raw
    .trim()
    .split(/\r?\n/)
    .filter((x) => x.trim() && !/^\s*\|?[-: |]+$/.test(x));
  if (!rows.length) return [];
  const split = (line) =>
    line
      .replace(/^\s*\||\|\s*$/g, "")
      .split(/\t|\||,/)
      .map((x) => x.replace(/\*\*/g, "").trim());
  const keys = [
    "Family name",
    "Given names",
    "Sex",
    "Date of birth",
    "Relationship status",
    "Relationship to applicant",
    "Is the family member deceased?",
  ];
  if (/^field$/i.test(split(rows[0])[0])) {
    const matrix = rows.map(split);
    if (
      matrix.length !== 8 ||
      matrix.some((row) => row.length !== matrix[0].length)
    )
      throw Error("请提供七行完整字段，包含是否已故");
    return familyRecords(
      matrix[0]
        .map((_, i) =>
          matrix
            .slice(1)
            .map((row) => row[i])
            .join("\t"),
        )
        .join("\n"),
    );
  }
  const header = split(rows[0]).map(
    (x) =>
      ({ relationship: keys[5], deceased: keys[6], dob: keys[3] })[
        x.toLowerCase()
      ] || keys.find((k) => k.toLowerCase() === x.toLowerCase()),
  );
  const hasHeader = header.includes(keys[0]);
  if (hasHeader) rows.shift();
  const seen = new Set();
  return rows.map((line) => {
    const parts = split(line);
    const labels = hasHeader ? header : keys;
    if (
      parts.length !== labels.length ||
      labels.some((x) => !x) ||
      new Set(labels).size !== labels.length
    )
      throw Error("家庭成员表头或列数有误");
    const record = Object.fromEntries(labels.map((k, i) => [k, parts[i]]));
    if (
      keys.some(
        (k) => !record[k] || /^(?:xx+|tbc|unknown|待确认)$/i.test(record[k]),
      )
    )
      throw Error("请补全每人的七列资料");
    record[keys[3]] = dateValue(keys[3], record[keys[3]]);
    if (!/^(yes|no)$/i.test(record[keys[6]]))
      throw Error("是否已故请填 Yes 或 No");
    const id = (record[keys[0]] + " " + record[keys[1]]).toLowerCase();
    if (seen.has(id)) throw Error("同名成员请分开核对");
    seen.add(id);
    return record;
  });
}
if (typeof module !== "undefined") module.exports.familyRecords = familyRecords;
