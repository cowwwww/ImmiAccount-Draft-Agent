# ImmiAccount Draft Agent

A Chrome extension prototype for migration professionals reviewing Australian visa application drafts. It checks a JSON draft against a selected visa profile, previews matching text fields and fills only the fields you select.

**Prototype · Six visa profiles · Manual review required**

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

Open the partner draft and choose **Start Agent · 原页填写** in the toolbar. Expand the materials section first to select a passport and enter the name as FAMILY, GIVEN. Passport mode supports a limited Chinese passport layout, checks printed details against machine-readable check digits and uses local OCR. Alternatively, on any supported 47SP form page, a local `~/Library/Application Support/ImmiDraft/case.json` must specify the matching `trn`, `applicant`, an absolute `passport` path and optionally a `notes` path with an array of `approved_lines`. When reopening the popup, click Start Agent directly to reuse this configuration. Later pages skip applicant passport OCR. The Sponsor form uses separate local `sponsor` (FAMILY, GIVEN) and `sponsor_passport` (absolute path) entries for a supported Australian passport layout. The sponsor document stays local. An optional sponsor_licence path enables local NSW residential address extraction on the sponsor contact page. Verify currency before use. A sponsor_answers record must match both name and trn and can supply explicitly confirmed Yes or No values under answers. Missing answers stay blank. Manual file selections are temporary. Starting with that configuration sends matching approved lines for AI matching when needed. For page 2 the optional context object accepts confirmed outside and entry300 answers (Yes or No) and visa (820/801). Omit unknowns. Recheck location before each run. Page readback does not confirm a server save. Remove the configuration when switching cases.

For AI matching, set OPENAI_API_KEY in the native host environment or a private ignored .env.local file in the project root. Only select documents approved for external processing. Folder mode sends selected extracted text, applicant name, page title and candidate fields to OpenAI Responses with store disabled. Keep passports and health records out of this selection. The local passport input is separate. The API can misattribute facts even when an exact quote matches. Review all fields before continuing.

The worker checks the tab and transaction reference, re-reads changing fields, preserves existing values and pauses on conflicts. XX is a visual marker only. AI cannot supply Yes/No answers. With auto Next enabled, missing fields (even optional ones) or alerts can pause navigation. The worker waits for a page number change after one click and stops at recognised review, declaration or attachment screens. Stop does not undo writes. Portal autosave may apply. Full end-to-end navigation has not been verified.

For the additional DOM test install jsdom 26 in a separate development directory, set NODE_PATH to its node_modules and run `node runner.test.js`.

## Single-page review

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

- [review.html](review.html) provides the popup. [review.js](review.js) handles JSON validation, preview and field selection using plain JavaScript.
- Manifest V3 uses `activeTab` and `scripting`. The field scanner checks for HTTPS and the exact host `online.immi.gov.au`.
- [worker.js](worker.js) runs the 47SP loop with [runner.js](runner.js). [bridge.py](bridge.py) provides native messaging, local extraction and optional API requests. Keep client files, keys and screenshots out of Git and issues.
