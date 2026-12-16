const { JSDOM } = require("jsdom"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm");
const { step } = require("./runner"),
  { familyRecords, pastedAnswers } = require("./paste");
const w = new JSDOM("<body></body>", {
  url: "https://online.immi.gov.au/elp/app",
}).window;
w.HTMLElement.prototype.getClientRects = () => [1];
Object.defineProperty(w.HTMLElement.prototype, "innerText", {
  get() {
    return this.textContent;
  },
});
Object.assign(global, {
  document: w.document,
  location: w.location,
  Event: w.Event,
});
const jobs = new Map(),
  job = {},
  trn = "TEST123",
  tabId = 3;
jobs.set(tabId, job);
const scripting = {
  executeScript: async ({ func, args }) => [{ result: func(...args) }],
};
const apply = vm.runInNewContext(
  fs.readFileSync("flow.js", "utf8") + "\napplyPlan",
  { jobs, step, chrome: { scripting }, setTimeout: (f) => f() },
);
const title = "Sponsor's Immediate Family Members",
  page = 16;
const question =
  "Does the sponsor have any parents, siblings or children including those that are deceased?";
let names = [],
  next = 0;
const render = (n, t, html) => {
  document.body.innerHTML = `Application for migration to Australia by a partner (TRN): TEST123 ${n}/27 <h2>${t}</h2><form>${html}</form>`;
};
const radio = (k, checked = false) =>
  `<fieldset><legend>${k}</legend><label><input type=radio name=x ${checked ? "checked" : ""}>Yes</label><label><input type=radio name=x>No</label></fieldset>`;
function list() {
  render(
    page,
    title,
    radio(question, names.length > 0) +
      "<table>" +
      names.map((x) => "<tr><td>" + x + "</td></tr>").join("") +
      "</table><button type=button id=add>Add</button><button type=button id=next>Next</button>",
  );
  document.querySelector("#next").onclick = () => {
    next++;
    render(17, "Next page", "<label>Address<input></label>");
  };
  document.querySelector("#add").onclick = () => {
    render(
      page,
      "Immediate family member",
      [
        "Family name",
        "Given names",
        "Sex",
        "Date of birth",
        "Relationship status",
        "Relationship to applicant",
      ]
        .map((k) => "<label>" + k + "<input></label>")
        .join("") +
        radio("Is the family member deceased?") +
        "<button type=button id=confirm>Confirm</button>",
    );
    document.querySelector("#confirm").onclick = () => {
      names.push(
        [...document.querySelectorAll("input")]
          .slice(0, 2)
          .map((n) => n.value)
          .join(" "),
      );
      list();
    };
  };
}
async function test() {
  list();
  const members = familyRecords(
    "Example,Alex,Male,01 Jan 1960,Married,Father,No\nSample,Jane,Female,02 Dec 1962,Married,Mother,No",
  );
  const m = { trn, page, title, tabId, members, advance: true };
  assert.match(await apply(m, job), /已进入下一页/);
  assert.deepEqual(names, ["Example Alex", "Sample Jane"]);
  assert.equal(next, 1);
  list();
  assert.match(await apply(m, job), /同名/);
  assert.throws(() =>
    familyRecords("Example,Alex,Male,01 Jan 1960,Married,Father,TBC"),
  );
  render(
    15,
    "Contact",
    '<label>Country<select><option value="">Choose</option><option>AUSTRALIA</option></select></label><label id=state>State or Province<input></label>',
  );
  document.querySelector("select").onchange = () =>
    (document.querySelector("#state").innerHTML =
      'State / Territory<select><option value="">Choose</option><option>New South Wales</option></select>');
  const r = await apply(
    {
      tabId,
      page: 15,
      title: "Contact",
      trn,
      answers: { Country: "AUSTRALIA", "State / Territory": "New South Wales" },
    },
    job,
  );
  assert.match(r, /回读 2/);
  const fields = ["Family name", "Date of birth", "Details", "Ready?"].map(
    (key) => ({
      key,
      choices: key === "Ready?" ? ["Yes", "No"] : [],
      multiline: key === "Details",
    }),
  );
  const plan = pastedAnswers(
    "| Family name | Example |\nDate of birth\t2000-12-05\nReady?\nNo\nDetails:\nLine one\n\nLine two",
    fields,
  );
  assert.deepEqual(
    { ...plan.answers },
    {
      "Family name": "Example",
      "Date of birth": "05 Dec 2000",
      "Ready?": "No",
      Details: "Line one\n\nLine two",
    },
  );
  assert.equal(
    Object.keys(pastedAnswers("Family name: A\nFamily name: B", fields).answers)
      .length,
    0,
  );
  console.log(
    "Paste, dynamic select, family queue, duplicate guard and Next passed",
  );
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
