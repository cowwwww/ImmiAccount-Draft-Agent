const { JSDOM } = require("jsdom");
const { step, dateValue } = require("./runner");
const assert = require("node:assert/strict");
const w = new JSDOM("<body></body>", {
  url: "https://online.immi.gov.au/elp/app",
}).window;
Object.assign(global, {
  document: w.document,
  location: w.location,
  Event: w.Event,
});
w.HTMLElement.prototype.getClientRects = () => [1];
Object.defineProperty(w.HTMLElement.prototype, "innerText", {
  get() {
    return this.textContent;
  },
});
let count = 0;
function render(page, title, html) {
  document.body.innerHTML =
    "<h1>Application for migration to Australia by a partner</h1> (TRN): TEST123 " +
    page +
    "/27 <h2>" +
    title +
    "</h2><form>" +
    html +
    '<button type="button">Next</button></form>';
  document.querySelector("button").onclick = () => count++;
}
const question =
  "Did the applicant arrive in Australia on a Prospective Marriage visa?";
render(
  2,
  "Application context",
  "<label>Give details<textarea></textarea></label><fieldset><legend>" +
    question +
    '</legend><label><input name="arrival" type="radio">Yes</label><label><input name="arrival" type="radio">No</label></fieldset>',
);
const plan = {
  2: {
    title: "Application context",
    answers: { "Give details": "Example", [question]: "XX" },
  },
  3: {
    title: "Applicant",
    answers: { "Family name": "EXAMPLE", Country: "Example" },
  },
};
function run(page = 2, id = "TEST123") {
  return step(id, plan, true, true, page);
}
assert.equal(run().changed, "Give details");
assert.equal(run().fields[1].key, question);
assert.equal(document.querySelector(":checked"), null);
assert.equal(count, 0);
plan[2].answers[question] = "No";
assert.equal(run().changed, question);
assert.equal(run().clicked, true);
assert.equal(count, 1);
run(3);
assert.equal(count, 1);
render(
  3,
  "Applicant",
  '<label>Family name<input></label><label>Country<select><option value="">Select</option><option>Example</option></select></label>',
);
assert.equal(run(3, "OTHER").stop, true);
assert.equal(run(3).changed, "Family name");
assert.equal(run(3).changed, "Country");
assert.equal(run(3).clicked, true);
assert.equal(count, 2);
render(4, "Attach documents", '<input type="file">');
assert.equal(run(4).special, "upload");
assert.equal(run(4).clicked, undefined);
render(
  27,
  "Declarations",
  '<label>Details<textarea></textarea></label><label>I agree<input type="checkbox"></label>',
);
plan[27] = {
  title: "Declarations",
  answers: { Details: "Example", "I agree": "Yes" },
};
assert.equal(run(27).changed, "Details");
assert.equal(run(27).fields[1].blocked, true);
assert.equal(run(27).clicked, undefined);
render(
  1,
  "Terms and conditions",
  '<label>I accept<input type="checkbox"></label>',
);
assert.equal(run(1).special, "terms");
assert.equal(run(1).fields[0].blocked, true);
render(26, "Review", "<table><tr><td>Address</td><td>XX</td></tr></table>");
assert.deepEqual(run(26).flags, ["Address"]);
render(27, "Attach documents", '<h3>Passport</h3><input type="file">');
document.body.innerHTML = document.body.innerHTML.replace("27/27", "");
assert.deepEqual(run(0).categories, ["Passport"]);
assert.equal(count, 2);
assert.equal(dateValue("Date of birth", "2000-12-05"), "05 Dec 2000");
console.log("47SP fixture passed");
render(
  3,
  "Applicant",
  '<div role="alert">Check expiry</div><label>Family name<input></label><label>Country<select><option value="">Select</option><option>Example</option></select></label>',
);
assert.equal(run(3).changed, "Family name");
assert.equal(run(3).changed, "Country");
assert.equal(run(3).hasAlerts, true);
assert.equal(count, 2);
const { evidence } = require("./agent");
assert.deepEqual(
  Object.keys(
    evidence(
      [{ key: question, choices: ["Yes", "No"] }],
      ["No evidence"],
      [{ key: question, source: 0, value: "No", quote: "No evidence" }],
    ),
  ),
  [],
);
const { contextAnswers } = require("./runner");
const locationQuestion = "Is the applicant currently outside Australia?";
const typeQuestion =
  "Select the type of partner visa the applicant is applying for";
const option =
  "Partner visa (Temporary) subclass 820 and Partner visa (Permanent) subclass 801";
render(
  2,
  "Application context",
  '<div role="alert">Required</div>' +
    [
      [locationQuestion, "Yes", "No"],
      [typeQuestion, "Other", option],
    ]
      .map(
        ([q, a, b], i) =>
          `<fieldset><legend>${q}</legend><label><input aria-invalid="true" type="radio" name="g${i}">${a}</label><label><input type="radio" name="g${i}">${b}</label></fieldset>`,
      )
      .join(""),
);
const fields = step(null, {}, false, false, 0).fields;
assert.equal(Object.keys(contextAnswers(fields, {})).length, 0);
plan[2].answers = contextAnswers(fields, { outside: "No", visa: "820/801" });
assert.equal(run().changed, locationQuestion);
assert.equal(run().changed, typeQuestion);
assert.equal(run().hasAlerts, true);
assert.equal(document.querySelectorAll(":checked").length, 2);
assert.equal(count, 2);
assert.equal(
  contextAnswers([{ key: question, choices: ["Yes", "No"] }], {
    entry300: "No",
  })[question],
  "No",
);
render(
  13,
  "Sponsor",
  '<label>Family name<input value="OTHER"></label><label>Given names<input></label>',
);
plan[13] = {
  title: "Sponsor",
  bound: true,
  identity: { "Family name": "EXAMPLE", "Given names": "TEST" },
  answers: { "Given names": "TEST" },
};
assert.equal(run(13).stop, true);
assert.equal(document.querySelectorAll("input")[1].value, "");
document.querySelector("input").value = "EXAMPLE";
assert.equal(run(13).changed, "Given names");
const { sponsorAnswers } = require("./runner");
const sponsorKey = "Does this sponsor have other identity documents?";
const binary = { key: sponsorKey, choices: ["Yes", "No"] };
assert.equal(Object.keys(sponsorAnswers([binary])).length, 0);
for (const v of ["Yes", "No"])
  assert.equal(sponsorAnswers([binary], { otherIdentity: v })[sponsorKey], v);
assert.equal(
  Object.keys(sponsorAnswers([binary, binary], { otherIdentity: "No" })).length,
  0,
);
assert.equal(
  Object.keys(
    sponsorAnswers([{ ...binary, blocked: true }], { otherIdentity: "No" }),
  ).length,
  0,
);
