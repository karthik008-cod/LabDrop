# LabDrop AI evaluation set

Real-world files a student might upload, plus automatic checks a good answer must pass.
Use it to measure the AI before and after any prompt or model change.

## Run
```
node ai-eval/run-eval.js                      # current ai-service.js
node ai-eval/run-eval.js path/to/other.js old # compare another version
```
Needs `GEMINI_API_KEY` in `.env`. Report: `ai-eval/results/<label>/REPORT.md` (git-ignored).
One run is about 30 AI calls, so it uses the same Gemini quota as the live site.

## Files (`files/`)
| File | Upload name | What it tests |
|---|---|---|
| os_notes_cpu_scheduling.pdf | unit2.pdf | Theory notes |
| exp5_lab_manual_stack.pdf | exp5.pdf | Lab manual with no code (AI must write it) |
| uml_activity_atm_library.pdf | SE_assignment.pdf | Two activity diagrams on two pages |
| java_bank_account.pdf | program7.pdf | Program printed in a PDF |
| scanned_cn_osi_notes.pdf | scan_0012.pdf | Scanned page, no text layer |

Upload names are deliberately vague so the AI has to read the file, not guess from its name.
Rebuild the files with `python ai-eval/make-test-files.py ai-eval/files`.

## Add a case
When a user reports a bad answer, add a similar file to `files/` and a case to `cases.json`
(`mustInclude`, `mustNotMatch`, `drillTerms`). Then fix the prompts until it passes.
