# Engineering Drawing & Activity Tracker (`project-layout-tracker`)

A bilingual (`English` / `Arabic`, `LTR` / `RTL`) **Interactive Project Layout & Activity Tracker** built with pure **HTML5**, **CSS3**, and **vanilla JavaScript**. Users can upload project drawings (`PDF`, `PNG`, `JPG`, `SVG`), draw infrastructure and building elements directly over the drawing, assign **Statuses as Execution Stages** to each element with live canvas coloring, filter and inspect progress, and export/import JSON backups or print-ready PDF reports.

---

## Features

### 1. Bilingual Architecture & Multi-Project / Multi-Sheet Management (`EN` / `AR`, `LTR` / `RTL`)
- Instant switching between **English (`LTR`)** and **Arabic (`RTL`)** via `#btnLangToggle`, persisted in `localStorage` under `plt_lang_v1`.
- **Multi-Project Manager:** Create (`#btnNewProject`), switch (`#projectSelect`), and delete (`#btnDeleteProject`) projects, persisted in `localStorage` (`plt_layout_data_v1`, v2 schema with automatic migration from legacy single-project and sub-activity states).
- **Multi-Sheet Drawings:** Each project supports multiple drawing sheets (`#sheetTabs`, `#btnAddSheet`, `#btnReplaceDrawing`, `#btnRenameSheet`, `#btnDeleteSheet`), each with its own drawing, rotation, and isolated elements. Clicking **Replace Drawing** (`#btnReplaceDrawing`) when a sheet already has elements opens `#modalReplaceDrawing` to choose **Keep Existing Elements**, **Clear Existing Elements**, or **Cancel**.
- Technical identifiers (element codes, zoom percentages, KPI counts, and dates) are isolated with `.ltr-isolate` (`direction: ltr; unicode-bidi: isolate; font-variant-numeric: tabular-nums;`).
- Editable project header fields (`#projectNameInput`, `#projectCodeInput`, `#reportingDateInput`) and dynamic active-sheet KPI summary cards (`#kpiStrip`) displaying **Total Elements** (`#kpiTotal`) plus execution-stage cards **only for statuses with at least one element (`count >= 1`) on the active sheet** (showing `0 (0%)` cleanly when empty, and synced identically to `#printKpiRow` in the PDF report).

### 2. Engineering Drawing Canvas, Upload & CAD/Revit Guidance
- **Built-in Sample Site Plan (`SVG`) & Reset:** Loads automatically on first visit. Clicking **Reset Sample Plan** (`#btnResetSample`) prompts for confirmation and wipes all drawings, elements, and rotation (`0°`), leaving only the default execution statuses on a clean empty canvas.
- **Upload Drawing (`#btnUploadDrawing`):**
  - Supports client-side **`PDF`** rendering via PDF.js (`pdf.min.js`) with multi-page navigation (`#pdfControls`, `#btnPdfPrev`, `#btnPdfNext`, `#pdfPageReadout`).
  - Supports **`PNG`**, **`JPG` / `JPEG`**, and **`SVG`** image files.
  - Selecting a native **`.dwg`** or **`.rvt`** file displays a bilingual notice (`#noticeBanner`) explaining that browsers cannot natively render proprietary binary CAD/BIM files and guiding users to export/plot to `PDF`, `SVG`, or `PNG`.
- **Viewport Controls:** Zoom In (`#btnZoomIn`), Zoom Out (`#btnZoomOut`), mouse-wheel zoom, click-and-drag pan, Fit View (`#btnFitView`), and Drawing Rotation (`#btnRotateCcw`, `#btnRotateCw`, `#btnRotateReset` / `#rotationReadout` for `0°`, `90°`, `180°`, `270°` with upright counter-rotated labels) with a `dir="ltr"` zoom percentage readout (`#zoomReadout`).

### 3. Grouped Drawing Tools, Execution Stages & Dynamic Coloring
- **Toolbar Tool Groups:**
  - **Selection & Drawing (`#groupSelectDraw`):** `Select`, `Pin / Marker`, `Polyline` (with `#polylineStrokeControl` presets & numeric input), and `Polygon`, plus contextual `#btnFinishShape`, `#btnUndoPoint`, and `#btnCancelDraw`.
  - **Edit & Combine (`#groupEditCombine`):** `Multi-Select` (`#btnMultiSelect` / `#selectionCountBadge`), `Join` (`#btnJoinElements`), `Explode` (`#btnExplodeElement`), and `Edit Shape` (`#btnEditShape` / `#btnUndoEdit` / `#btnCancelShapeEdit`).
  - **View & Display (`#groupViewControls`):** PDF pagination, Zoom (`−`, `100%`, `+`, `Fit View`), Rotation (`↺ 90°`, `0°`, `↻ 90°`), and `#fillOpacityControl` (`Fill Opacity`).
- **Drawing Tools (`[data-tool]`):**
  - **Select (`select`):** Click any drawn element on the SVG overlay or sidebar list to inspect it, or drag to pan.
  - **Pin / Marker (`pin`):** Single click to place a point marker.
  - **Polyline (`polyline`):** Multi-click path for utility lines; finish via double-click, `Enter`, or `#btnFinishShape`. Includes **Line Width (px)** (`#polylineStrokeControl` presets `2`/`5`/`8`/`12` + numeric `#toolbarStrokeWidthInput` while drawing, and `#inspectorStrokeWidthInput` + presets in the Element Inspector after drawing), preserved across `Join`/`Explode`, PDF snapshots, and JSON export/import.
  - **Polygon (`polygon`):** Multi-click closed shape for buildings/zones; finish via double-click, `Enter`, or `#btnFinishShape`. Closed shapes (`Polygon` and closed `Composite` parts) render with a stronger default **Fill Opacity** (`45%`) adjustable live via `#fillOpacityRange` / `#fillOpacityReadout` (`10%–100%`), persisted in `localStorage` and JSON backups.
  - Includes **Undo Point** (`#btnUndoPoint`) and **Cancel** (`#btnCancelDraw` / `Esc`).
  - **Multi-Select, Join & Explode:** Toggle `#btnMultiSelect` (or `Shift`/`Ctrl`/`Cmd`-click) to select multiple elements (`#selectionCountBadge`), **Join** (`#btnJoinElements`) them into a single `composite` network element sharing one status/color, or **Explode** (`#btnExplodeElement`) a composite element back into independent elements.
  - **Interactive Shape / Vertex Editing (`#btnEditShape`):** Select any `Pin`, `Polyline`, `Polygon`, or `Composite` element and click **Edit Shape** to drag vertex handles (`.vertex-handle`), insert vertices via midpoint handles (`.midpoint-handle`), remove vertices (`Shift+Click` or right-click), **Undo** (`#btnUndoEdit`), or **Cancel Edit** (`#btnCancelShapeEdit`).
  - All geometry is stored in normalized `0..1` coordinates relative to the drawing dimensions.
- **Statuses as Execution Stages & Dynamic Coloring:**
  - Each drawn element is directly assigned a **Status (Execution Stage)** (`#inspectorStatusSelect`) in the Element Inspector; changing an element's status immediately updates its color on the SVG canvas, its badge in Drawn Elements, and top-level KPIs.
- **Status & Color Manager (`#btnStatusManager` / `#modalStatuses`):**
  - Includes default execution stages (`Not Started`, `In Progress`, `Inspection / Review`, `Delayed / Blocked`, `Completed`) plus custom stage creation, bilingual renaming (`EN`/`AR`), a curated ready-made color palette as the primary selector, and a secondary **Custom Color** control showing a synchronized `<input type="color">` square and `dir="ltr"` `HEX` text input whenever a non-preset or custom color is active—auto-applying and persisting color changes immediately without needing a separate Save click.

### 4. Filtering, Visibility, Position Nudges, JSON Backup & PDF Report
- **Search & Status Filter:**
  - Quick search by element code or name (`#searchInput`).
  - Status filter (`#statusFilterSelect`) for **All Statuses** or any specific execution stage.
  - Display mode (`#filterModeSelect`) to either **Highlight Matches** (dim non-matching elements) or **Hide Non-Matching**, plus an empty-state message when no elements match.
- **Visibility & Position Nudges:**
  - Each row in **Drawn Elements** (`#elementsList`) shows its execution stage badge and a **Show / Hide on Canvas** toggle button.
  - The Element Inspector includes **Adjust Position / Coordinates** nudge buttons (`← Left`, `Right →`, `↑ Up`, `↓ Down`) to fine-tune placement.
- **Top-Corner JSON Backup Menu (`#btnDataCornerMenu` / `#dataCornerMenu`):**
  - **Export JSON (`#btnExportJson`):** Downloads a formatted `.json` backup of project metadata, statuses, elements, and drawing metadata.
  - **Import JSON (`#btnImportJson`):** Validates and restores a `.json` backup (both `v2` multi-project/multi-sheet and legacy `v1`/sub-activity backups, normalizing drawing/geometry/status fields) into `localStorage` (`plt_layout_data_v1`), showing a localized success, quota warning, or error notice.
- **Executive PDF Report (`#btnExportPdfReport`):**
  - Populates a dedicated print-ready report (`#printReportSection`, styled with `@media print`) for the active sheet—displaying report headers, project name, code/location, reporting date, active sheet, rotation, export timestamp, active-sheet used-status KPIs (`#printKpiRow`), and visual drawing + shape snapshot, while hiding report tables (`#printTableSection` / `.print-table`) on print—and invokes `window.print()`.

---

## File Structure

| File | Purpose |
| --- | --- |
| `index.html` | Application shell, header/KPIs, drawing viewport, sidebar, modals, and print report section |
| `styles.css` | Responsive `LTR`/`RTL` styles, viewport/SVG overlay, mobile layout, and `@media print` report rules |
| `i18n.js` | Bilingual `EN`/`AR` dictionary and `localStorage` (`plt_lang_v1`) switcher |
| `layout-engine.js` | Multi-project/multi-sheet state management, legacy migration, sample site plan, KPIs, JSON export/import, and `localStorage` (`plt_layout_data_v1`) persistence |
| `app.js` | Canvas pan/zoom/rotation, drawing & vertex-editing tools, SVG rendering, filtering, inspector, modals, and print report population |

---

## Running Locally & Live Deployment

- **Live Demo (GitHub Pages):** https://ahmanwar.github.io/project-layout-tracker/
- **Repository:** https://github.com/AhmAnwar/project-layout-tracker
- **Running Locally:** Serve the `project-layout-tracker` folder using any static HTTP server (for example, `http://localhost:8090/index.html`). All state is stored client-side in `localStorage`.
