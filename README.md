# NoticePlain

Open-source, local-first web app that turns dense government, tax, and legal PDFs into plain-language action checklists with exact page citations, client-side PII redaction, local-language output, and offline calendar/print exports.

> **Informational tool only — not legal or tax advice.**

---

## Key Features

### Phase 1 — Core Extraction Engine & Split-Screen Shell
- **Local PDF Parsing (`pymupdf` / `fitz`):** Extracts selectable text page-by-page while preserving `page_number`, page dimensions, and block/line bounding box coordinates (`bbox`).
- **Strict JSON Schema:** Validates every LLM response against strict Pydantic models (`summary`, `deadlines`, `required_documents`, `eligibility_or_rules`, `watchouts`, and `action_checklist`) with out-of-range page checks.
- **Dark & Archival-Paper Light Themes:** Default dark canvas (`#090A0F`, `#11131A` cards) plus a warm archival-paper light mode toggle.
- **One-Click Sample Fixture:** Ships with a realistic 3-page fictional municipal compliance notice (`fixtures/sample_notice.pdf`) so you can test the entire flow immediately.

### Phase 2 — Motion Choreography & Citation Linking
- **Calibrated Spring Physics (`framer-motion`):** Standardized `stiffness: 380, damping: 30, mass: 0.8` spring tokens with `<MotionConfig reducedMotion="user">`.
- **Dropzone-to-Workspace Morph:** Shared `layoutId="workspace-shell"` transitions smoothly from Dropzone → live Scanner Beam → 50/50 Split-Screen Workspace.
- **Scanner-Beam Extraction State:** Renders page 1 of the uploaded PDF with a vertical laser scan beam and live telemetry pills (`Reading Pages → Extracting Clauses → Verifying Deadlines`).
- **Citation-Jump & Spotlight Highlight:** Clicking any Deadline, Watchout, Document, or Rule card smoothly scrolls the left-hand PDF viewer to `page_number` and pulses an **Indigo** or **Amber** ring directly around `exact_quote` using PyMuPDF line coordinates.
- **Tactile Micro-Interactions:** Cursor-tracking radial spotlight border glow, `layoutId` sliding pill section filter (`All`, `Deadlines`, `Watchouts`, `Checklist`), and spring-drawn SVG checkmarks with smooth `layout` reflow.

### Phase 3 — Privacy Redaction, Local Languages & Offline Exports
- **Client-Side PII Redaction Shield:** Toggle **Privacy Redaction Mode** before processing to detect common PII completely inside the browser (`pdfjs`): names/entities, PAN, SSN, Aadhaar, phone numbers, email addresses, and case/reference numbers.
  - Inspect or toggle individual masked tokens (`[PERSON_1]`, `[ID_1]`, `[PHONE_1]`, `[EMAIL_1]`, `[CASE_1]`) in the **Redaction Preview Drawer**.
  - When enabled, only redacted text is sent to `/api/extract-redacted` — raw unredacted PDF bytes never leave your browser — and placeholders are **re-hydrated locally** in the final UI.
- **Clause-Aware Local Language Switcher:** Smooth `layoutId` header switcher for **English**, **Hindi**, **Spanish**, **Tamil**, and **Kannada**. Translates plain-language `summary`, `watchouts`, and `action_checklist` steps while preserving official statutory terms, form numbers, and dates in brackets (e.g., `(Form MBL-REC)`). Crossfades smoothly on switch.
- **Download `.ics` Reminders:** Exports a valid RFC 5545 `.ics` calendar file with **T-7 days** and **T-2 days** reminder events before every parseable deadline.
- **Print / Save Action Sheet:** Clean `@media print` stylesheet and **Print Checklist** button formatted as a 1-page office-visit prep sheet.

### Phase 4 — Real-World PDF Hardening & Public Hosting Safety
- **Scanned PDF OCR Fallback:** If any page yields fewer than 40 characters of selectable text, PyMuPDF renders it to 300 DPI in memory and extracts text + bounding boxes using `rapidocr_onnxruntime` (or `pytesseract` fallback). Coordinates are converted back into PDF points so citation highlights continue working seamlessly.
- **Long-Document Page Chunking:** PDFs over 6 pages are automatically split into overlapping chunks (5 pages per chunk, 1-page overlap), extracted per chunk, deduplicated, and merged cleanly.
- **Public Hosting Safety Guards:**
  - Strict **15 MB** max upload size and **`%PDF-` magic-byte header validation**.
  - Per-IP rate limiting via `slowapi` (`10/hour` on extraction endpoints, configurable via `RATE_LIMIT_EXTRACTIONS`).
  - Strictly **in-memory processing** — uploaded PDFs are never persisted to disk.
  - **Privacy Redaction Mode** defaults to **ON** for public visitors.

---

## Architecture

```
noticeplain/
├── fixtures/
│   ├── generate_sample_pdf.py      # PyMuPDF generator for the 3-page mock gov notice
│   ├── sample_notice.pdf           # Realistic fictional compliance notice PDF
│   ├── sample_extraction.json      # Verified strict-schema extraction for sample notice
│   └── sample_translations.json    # Verified clause-aware Hindi/Spanish/Tamil/Kannada fixture
├── backend/
│   ├── .env.example                # LLM provider config (Ollama / OpenAI / Gemini)
│   ├── requirements.txt
│   ├── app/
│   │   ├── config.py               # Env-driven Settings
│   │   ├── schemas.py              # Strict Pydantic models (coordinates, notice, redacted, translate)
│   │   ├── pdf_parser.py           # PyMuPDF page/block/line coordinate extraction
│   │   ├── llm_client.py           # OpenAI-compatible, native Gemini, and local Ollama client
│   │   └── main.py                 # FastAPI server with CORS
│   └── tests/
│       └── test_api.py             # Pytest suite covering parsing, quotes, schema, CORS & translation
└── frontend/
    ├── .env.local.example
    ├── package.json                # Next.js 14 (App Router), Tailwind, framer-motion, lucide-react, react-pdf
    └── src/
        ├── app/                    # layout.tsx, globals.css (theme tokens + @media print), page.tsx
        ├── components/             # TopBar, UploadDropzone, ScannerOverlay, PdfViewer,
        │                           # InsightsPanel, SpotlightCard, CitationBadge, RedactionDrawer
        └── lib/                    # api.ts, types.ts, motion.ts, citationMatch.ts,
                                    # piiRedactor.ts, icsExport.ts
```

---

## Quickstart

### 1. Backend (FastAPI + PyMuPDF)

```powershell
cd backend
copy .env.example .env
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 2. Local Ollama Setup (Recommended for Full Privacy)

1. Install Ollama from [ollama.com](https://ollama.com).
2. Pull a JSON-capable instruction model:
   ```powershell
   ollama pull llama3.1:8b
   ```
3. Start the Ollama server (`ollama serve`).
4. In `backend/.env`:
   ```env
   LLM_PROVIDER=ollama
   OLLAMA_BASE_URL=http://localhost:11434
   OLLAMA_MODEL=llama3.1:8b
   ```

### 3. Cloud API Setup (Alternative)

**OpenAI or OpenAI-compatible endpoint (including Gemini's OpenAI endpoint):**
```env
LLM_PROVIDER=openai
OPENAI_API_KEY=your_api_key_here
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4o-mini
```

**Native Google Gemini REST API:**
```env
LLM_PROVIDER=gemini
GEMINI_API_KEY=your_gemini_key_here
GEMINI_MODEL=gemini-2.0-flash
```

### 4. Frontend (Next.js App Router)

Requires Node.js 18+ (LTS recommended):

```powershell
cd frontend
copy .env.local.example .env.local
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Usage Guide & Walkthrough

1. **Upload or Test Instantly:** Drag-and-drop any selectable-text PDF or click **Load Sample Notice**.
2. **Optional — Privacy Redaction Mode:** Toggle the shield switch on the dropzone *before* choosing a file. Inspect detected PII in the **Redaction Preview Drawer**, uncheck anything you want left visible, and click **Send Redacted**.
3. **Scanner-Beam Extraction:** Watch the live first-page scanner overlay track progress (`Reading Pages → Extracting Clauses → Verifying Deadlines`).
4. **Split-Screen Review & Citation Jump:** Click any **Deadline**, **Watchout**, **Document**, or **Rule** card (or its `p. N` badge) to jump the PDF viewer directly to that page with an animated Indigo/Amber pulse ring around the verbatim quote.
5. **Switch Output Language:** Use the header pill switcher (**English / Hindi / Spanish / Tamil / Kannada**) to crossfade plain-language explanations while keeping exact statutory terms in brackets.
6. **Export Offline:**
   - Click **Download `.ics`** to import T-7 and T-2 day reminders into Google Calendar, Apple Calendar, or Outlook.
   - Click **Print Checklist** to generate a clean 1-page office-visit action sheet.

---

## Verification & Testing

Run the automated backend test suite:

```powershell
pytest backend/tests/test_api.py -v
```

This verifies:
- `/api/health`, `/api/sample/pdf`, and CORS headers for `http://localhost:3000`
- PyMuPDF page/block/line coordinate extraction across all 3 pages of `sample_notice.pdf`
- Verbatim `exact_quote` matching on every cited page
- Strict JSON validation (rejecting out-of-range pages and unexpected fields)
- Non-PDF, corrupt-PDF, and empty-redacted-payload error handling
- Clause-aware translation fixture responses for Hindi, Spanish, Tamil, and Kannada (verifying official form names are preserved verbatim)

Regenerate the sample PDF fixture anytime with:

```powershell
python fixtures/generate_sample_pdf.py
```

---

## API Reference

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Backend health, active LLM provider/model, and sample fixture availability |
| `POST` | `/api/extract` | Upload a PDF (`multipart/form-data`) for PyMuPDF parsing + strict JSON extraction |
| `POST` | `/api/extract-redacted` | Submit client-side PII-redacted page text so raw PDF bytes never leave the browser |
| `POST` | `/api/sample` | Parse `fixtures/sample_notice.pdf` and return verified extraction (`?use_live_llm=true` optional) |
| `GET` | `/api/sample/pdf` | Stream `fixtures/sample_notice.pdf` |
| `POST` | `/api/translate` | Translate `summary`, `watchouts`, and `action_checklist` into `hi` / `es` / `ta` / `kn` while preserving legal terms |
