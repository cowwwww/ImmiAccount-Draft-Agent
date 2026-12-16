# ImmiAccount Draft Agent

A Chrome extension for migration professionals. The toolbar supports the 27-page 47SP partner draft. A separate offline demo covers six visa profiles.

This independent project has no affiliation with the Australian Government. Only parts of the 47SP flow have been tested on a live draft. Use fictional data in local tests only. Never enter test data into a real application.

## Try the offline demo

[Download the ZIP](https://github.com/cowwwww/ImmiAccount-Draft-Agent/archive/refs/heads/main.zip), extract it and open **review.html** directly in Chrome. No installation or sign-in is required. Look for **OFFLINE DEMO**.

1. Select a visa profile. Each includes fictional example data.
2. Click **Check page**. The existing email should be skipped.
3. Select all available fields and click **Fill selected fields**. The demo advances to page 2. Check that the date reads **05 Dec 2000** and the original email remains.
4. Click **Reset demo** to start again. Changing subclass also resets the draft.

Opening the file directly runs a simulation. Loading the folder as an extension enables the separate portal workflow. The demo exercises the matching logic on simulated labels and cannot establish compatibility with live forms.

## 47SP on-page agent (experimental)

On macOS with Chrome, install the unpacked extension as below. For document mode install Swift command line tools and Python 3 at `/opt/homebrew/bin/python3`. Run `./setup.command EXTENSION_ID` using the ID from Chrome. This compiles a local Vision/PDFKit reader and registers a native messaging host for this ID. Repeat after changing installation paths, checking the existing registration first.

Open the draft, click **Immi Assistant**, and check the page and transaction suffix.

- **粘贴答案** accepts one field per line, such as `Country: AUSTRALIA`, two spreadsheet columns or a flat JSON object. Use the exact English labels. For a single paragraph choose the target field. Review the preview before clicking **填写当前页**. Unanswered binary questions can be marked No in one batch after checking them. Missing evidence alone cannot establish a negative answer.
- **案件文件夹** opens a macOS folder picker. The reader scans subfolders for text, JSON, CSV, TSV, DOCX, PDF and common images, up to 32 MiB per file. Extract ZIP archives first. Hidden files and linked directories are skipped. Check failures. **预览本地匹配** finds matching label/value pairs in structured documents and short OCR output. Review the person and values. OCR success does not guarantee field coverage. The local index holds paths, hashes, structured values and matching family tables under `~/Library/Application Support/ImmiDraft/folders/` per transaction. Reselect to refresh changed files. **移除索引** removes that index only.
- **家庭成员** accepts one person per line on an Immediate Family Members list. Paste seven spreadsheet columns in order: family name, given names, sex, birth date (05 Dec 2000), relationship status, relationship to applicant, deceased (Yes/No). Alternatively use local matching with one family.csv in the folder. Check which person's list is open. The worker adds each row, checks the list for the name and increased row count, and pauses on ambiguity. Existing No answers require manual correction before adding people.

On terms and declaration pages, paste ordinary details and complete personal attestations yourself. Review assistance flags visible placeholders and errors. Attachment suggestions use filename keywords only. Verify each file and upload it yourself. These screens require manual navigation.

For continuous mode assign document roles and names (FAMILY, GIVEN) once and save. **按已绑定案件连续填写** uses limited Chinese applicant passport, Australian sponsor passport and NSW sponsor licence layouts. A previously configured matching local `~/Library/Application Support/ImmiDraft/case.json` may also provide confirmed context and approved note excerpts for AI matching. Remove this file separately when retiring the case. Review any approved excerpts before starting continuous mode.

For AI matching, set OPENAI_API_KEY in the native host environment or a private ignored .env.local file in the project root. Only select documents approved for external processing. Folder mode sends selected extracted text, page title and candidate fields to OpenAI Responses with store disabled. Keep passports and health records out of this selection. The local passport input is separate. The API can misattribute facts even when an exact quote matches. Review all fields before continuing.

The worker checks the tab and transaction reference, re-reads changing fields, preserves existing values and pauses on conflicts. XX is a visual marker only. AI cannot supply Yes/No answers. With auto Next enabled, missing fields (even optional ones) or alerts can pause navigation. The worker waits for a page number change after one click and stops at recognised review, declaration or attachment screens. Stop does not undo writes. Portal autosave may apply. Full end-to-end navigation has not been verified.

For the additional DOM test install jsdom 26 in a separate development directory, set NODE_PATH to its node_modules and run `node runner.test.js`, `node flow.test.js` and `node popup.test.js`.

## Single-page review (offline demo)

1. Prepare one applicant’s draft. [Agent instructions](instructions.txt) provide an optional prompt for a separate document review workflow. Single-page JSON review runs locally.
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

- [popup.html](popup.html) provides the toolbar popup. [review.html](review.html) hosts the offline demo. [review.js](review.js) handles JSON validation, preview and field selection using plain JavaScript.
- Manifest V3 uses `activeTab` and `scripting`. The field scanner checks for HTTPS and the exact host `online.immi.gov.au`.
- [worker.js](worker.js) runs the 47SP loop with [runner.js](runner.js). [bridge.py](bridge.py) provides native messaging, local extraction and optional API requests. Keep client files, keys and screenshots out of Git and issues.
