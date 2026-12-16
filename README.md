# ImmiAccount Draft Agent

A Chrome extension prototype for migration professionals reviewing Australian visa application drafts. It checks a JSON draft against a selected visa profile, previews matching text fields and fills only the fields you select.

**Prototype · Six visa profiles · Manual review required**

This independent project has no affiliation with the Australian Government. The field labels have not been verified on live ImmiAccount forms. Use fictional data in local tests only. Never enter test data into a real application.

## Try the offline demo

[Download the ZIP](https://github.com/cowwwww/ImmiAccount-Draft-Agent/archive/refs/heads/main.zip), extract it and open **review.html** directly in Chrome. No installation or sign-in is required. Look for **OFFLINE DEMO**.

1. Select a visa profile. Each includes fictional example data.
2. Click **Check page**. The existing email should be skipped.
3. Select all available fields and click **Fill selected fields**. The demo advances to page 2. Check that the date reads **05 Dec 2000** and the original email remains.
4. Click **Reset demo** to start again. Changing subclass also resets the draft.

Opening the file directly runs a simulation. Loading the folder as an extension enables the separate portal workflow. The demo exercises the matching logic on simulated labels and cannot establish compatibility with live forms.

## 47SP continuous mode (experimental)

On a 27-page partner application open the extension and click **47SP · 连续填表**. Keep the separate window open. It binds to the original tab and checks the transaction reference on each pass. Review existing answers on the portal. Enter verified answers in the window, then press **开始 / 继续**. XX is a local missing-answer marker. The runner never converts unknowns to No.

For subsequent pages you can supply a plan using the exact page number, heading and question labels. This example illustrates the format only.

```json
{"3":{"title":"Applicant","answers":{"Family name":"EXAMPLE","Date of birth":"05 Dec 2000"}}}
```

The window checks each change, clicks Next once when the recognised fields are complete and waits for the expected page. An unplanned page opens for review. Missing answers, including optional blanks, can pause the run. Use **重新识别** after manual edits. **停止** ends the loop without reverting portal changes. Closing this window loses the in-memory plan. Review sensitive steps yourself. Detection depends on visible English headings, standard labelled controls and a TRN. Test coverage uses simulated pages, not a verified live end-to-end run.

Run the additional form test with jsdom 26 installed in a separate development directory and its node_modules on NODE_PATH using `node runner.test.js`.

## How it works

1. Prepare one applicant’s draft. [Agent instructions](instructions.txt) provide an optional prompt for a separate document review workflow. The extension itself makes no AI calls.
2. Select a subclass and paste the JSON. The extension checks the subclass and allowed field names.
3. Choose **Check page** to preview matches. Review the applicant, page, field labels and values yourself.
4. Tick individual matches and choose **Fill selected fields**. Verify each result on the page. The extension cannot sign, pay or lodge an application.

### Example draft

```json
{
  "subclass": "500",
  "fields": {
    "Family name": "EXAMPLE",
    "Given names": "Alex",
    "Confirmation of Enrolment code": "DEMO001"
  }
}
```

Use a string for the subclass. Supply at least one supported field. Values must be nonblank single-line strings of up to 200 characters. Omit uncertain values.

## Field coverage

All profiles accept `Family name`, `Given names`, `Passport number` and `Email address` for the primary applicant.

| Subclass | Profile | Additional labels |
| --- | --- | --- |
| 500 | Student | Confirmation of Enrolment code, Policy number |
| 600 | Visitor | Purpose of visit, Name of host |
| 485 | Temporary Graduate | Course name, Education provider, Policy number |
| 482 | Skills in Demand | Name of sponsoring organisation, Nominated occupation |
| 820 | Partner (temporary) | Sponsor family name, Sponsor given names |
| 801 | Partner (permanent) | Sponsor family name, Sponsor given names |

These profiles cover a subset of text inputs. Matching uses associated HTML labels and skips ambiguous, populated, disabled or read-only inputs. Dropdowns, native date pickers, file uploads and declarations remain manual. A matching label cannot establish the applicant’s identity or the actual visa subclass on the page.

## Dates and navigation

Text fields labelled Date of birth, Date of issue, Date of expiry, Passport issue date, Passport expiry date, Course start date or Course end date accept ISO dates or English abbreviated months. Both 2026-12-05 and 5 dec 2026 become **05 Dec 2026**. Invalid or ambiguous dates block preview.

In single-page mode, automatic Next is enabled in the offline demo and opt-in on the portal. Select all ready fields. Check skipped fields yourself before continuing. After filling, the extension looks for one enabled Next button on the same form. It stops on detected errors or sensitive steps. A click does not guarantee navigation. Check the page yourself and reopen the popup to preview the next page. Only use this option after verifying the button and page yourself.

## Run locally

Clone this repository and run the tests with a recent Node.js release. No package installation or API key is needed.

```sh
git clone https://github.com/cowwwww/ImmiAccount-Draft-Agent.git
cd ImmiAccount-Draft-Agent
node test.js
```

The tests use simulated inputs to check profile matching, subclass mismatches, preview behaviour and overwrite protection. They do not connect to the portal.

To inspect the popup, open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select the folder containing [manifest.json](manifest.json). Open **Immi Assistant** from Chrome’s extensions menu.

## Architecture and privacy

- [review.html](review.html) provides the popup. [review.js](review.js) handles JSON validation, preview and field selection using plain JavaScript.
- Manifest V3 uses `activeTab` and `scripting`. The field scanner checks for HTTPS and the exact host `online.immi.gov.au`.
- The extension has no database, analytics or external AI integration. Filling fields exposes the selected values to the page, which may autosave them. Clipboard history and any separate AI service have their own data handling.
- Keep client records, credentials, screenshots and real case examples out of commits, issues and pull requests. Use synthetic fixtures for bug reports.

## Next steps

Verify labels in an authorised test environment, add browser integration tests and evaluate document extraction with source references before connecting an AI service.
