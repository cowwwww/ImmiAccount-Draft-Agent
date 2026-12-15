const assert = require("node:assert/strict");
const { parseDraft, profiles, scan } = require("./review");
for (const [id, [name, ...labels]] of Object.entries(profiles)) {
  for (const label of labels) {
    const fields = { [label]: "EXAMPLE" };
    const json = JSON.stringify({ subclass: id, fields });
    assert.deepEqual(parseDraft(json, id), fields);
    assert.throws(() => parseDraft(json, id === "500" ? "600" : "500"));
    global.location = new URL("https://online.immi.gov.au/");
    const input = {
      getClientRects: () => [1],
      labels: [{ innerText: label }],
      type: "text",
      matches: () => false,
      value: "",
      validity: { valid: true },
      dispatchEvent() {},
      isConnected: true,
    };
    global.document = { querySelectorAll: () => [input] };
    scan(fields, false);
    assert.equal(input.value, "");
    scan(fields, true);
    assert.equal(input.value, "EXAMPLE");
    scan({ [label]: "OTHER" }, true);
    assert.equal(input.value, "EXAMPLE");
  }
  console.log(id, name, "passed");
}
assert.throws(() =>
  parseDraft('{"subclass":"600","fields":{"Policy number":"123"}}', "600"),
);
const sample = { "Family name": "DEMO" };
const field = () => ({
  getClientRects: () => [1],
  labels: [{ innerText: "Family name *" }],
  type: "text",
  matches: () => false,
  value: "",
  validity: { valid: true },
  dispatchEvent() {},
  isConnected: true,
});
let current = field();
global.document = { querySelectorAll: () => [current] };
scan(sample, false, false, "preview");
current = field();
scan(sample, true, false, "preview");
assert.equal(current.value, "");
global.document = { querySelectorAll: () => [current, field()] };
scan(sample, true);
assert.equal(current.value, "");
global.location = new URL("https://example.com");
assert.throws(() => scan(sample, true));
assert.throws(() => parseDraft("not json", "500"));
assert.deepEqual(
  parseDraft(
    '```json\n{"subclass":"500","fields":{"Family name":"DEMO"}}\n```',
    "500",
  ),
  sample,
);
console.log("Replacement, duplicate, origin and JSON checks passed");
