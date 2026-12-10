# ExhibitBind — Legal Exhibit Binder & Bates Stamper

**100% client-side, privacy-first Legal Exhibit Binder & Bates Stamper** built with Next.js App Router, TypeScript, Tailwind CSS, and `pdf-lib`.

Zero client files ever leave your browser. All image scaling, mixed-size PDF merging, Cover Page creation, clickable Table of Contents linking, Exhibit Divider insertion, and Bates stamping run strictly in browser memory.

## Features

- **Multi-File Dropzone & Reordering:** Drop mixed PNG, JPG, and PDF files. Drag-and-drop or keyboard reorder, inline exhibit title editing, delete, and automatic `Exhibit A, B, C…` or `Exhibit 1, 2, 3…` labeling.
- **Court-Ready Client-Side PDF Engine (`pdf-lib`):**
  - Standardizes mixed images and portrait/landscape/legal PDFs onto **US Letter (8.5×11 in)** or **A4 (210×297 mm)** with safe court margins.
  - Generates a formal **Cover Page** (optional Case Name, Case Number, Court Name, Prepared By) and a **clickable, paginated Table of Contents** with real PDF link annotations and sidebar PDF bookmarks (`/Outlines`).
  - Inserts toggleable **Exhibit Divider Sheets** before each exhibit.
  - Applies opaque-backed monospace **Bates Stamping** (custom prefix, starting number, zero-padding, all 4 corners, optional front-matter stamping).
- **1-Click Sample Case:** Load 5 realistic generated sample exhibits (mixed portrait/landscape contract PDF, billing portal screenshot PNG, demand letter PDF, stamped warehouse receipt JPG, and email thread PDF) to test compile-and-download in seconds.
- **Live Preview & 1-Click Download:** Live page/Bates count estimator, Quick Exhibit Jump Bar, embedded PDF preview, and instant `.pdf` download.

## Local Development

```bash
npm install
npm run dev
```

## Testing & Production Build

```bash
npm test
npm run lint
npm run build
```

## Deploy to Vercel

Import this repository into Vercel with zero configuration—no environment variables, databases, or server routes required.
