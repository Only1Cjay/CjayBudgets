# CjayBudgets

**BUDGETSxSAVINGS — a personal finance tracker for budgeting and saving, built for one person's real money.**

CjayBudgets is a simple, offline-first web app for tracking income, expenses, and savings in naira (₦). It was built by a PharmD student at the University of Benin to manage a student budget — allowance in, food, transport, and data out, with a savings pot on the side. There is no account to create and no server: your data lives in your own browser, with optional sync to your own Google Drive.

## Features

- **Budget tab** — one-screen home: total balance (reconciled with opening balance + money in − money out), budget left with safe-to-spend per day, and your last 5 transactions. The + button opens Add Expense, Add Income, Import Statement and Category Budgets.
- **Statement import** — upload a bank PDF (PalmPay layout recognised) or CSV statement, review auto-categorised rows (Confident / Guess / Needs Review / Duplicate), and confirm. Agent cash withdrawals (₦5,100 = ₦5,000 cash + ₦100 charge) split into Cash Out + Fees; repeated transfers to the same person are guessed as food-vendor payments and learned as rules once confirmed. CashBox Auto Save internal movements are ignored on import.
- **Monthly budget & envelopes** — set a monthly total and per-category envelopes, then watch spending against each.
- **Savings tab** — multiple savings goals as tappable cards (one-tap or exact-amount top-ups in a modal), next-milestone amount, and a deposits-and-withdrawals ledger.
- **Stats tab** — spending by category, a subscription detector (recurring debits flagged, with editable amount and due date), and a downloadable month-end recap image.
- **Settings tab** — display name (asked on first launch), learned import rules, Drive sync, backup/restore, statements, and contact links.
- **Search** — find entries quickly in the full transactions list.
- **Edit and delete** — open any entry or ledger item to change or remove it.
- **Print** — print a monthly budget view or a savings statement (via the browser's print dialog).
- **Local backup & restore** — export all data as a JSON file (`cjay-budgets-backup-YYYY-MM-DD.json`) and restore from a backup file later.
- **Google Drive sync (optional)** — sign in with Google to back up and sync your data to a folder in your own Drive. Google API calls are never cached; everything else works offline.
- **View-only mode** — open the app with `?view=1` for a read-only look (editing is hidden; sample data is shown if there is none yet).
- **Dark & light themes** — one-tap toggle, remembered on the device.
- **Offline PWA** — installable on your phone's home screen; a service worker caches the app so it works without internet, and notifies you when an update is available.

## How to use

1. Open the app in a browser (or install it to your home screen from the browser menu).
2. Tap **+** to log income/expense, import a bank statement PDF/CSV, or manage category budgets.
3. Switch between **Budget**, **Savings**, **Stats** and **Settings** in the bottom nav.
4. Tap a savings goal card to add money to it.
5. In Settings you can set your display name, connect Google Drive sync and export a local backup.

No installation, build step, or account is needed — it runs entirely as static files.

## Tech stack

- Plain HTML, CSS, and JavaScript — no framework, no build step
- Data stored in the browser's `localStorage` (key: `cjay_budgets_v1`)
- Google Drive API (via `gapi` + Google Identity Services) for optional sync
- Font Awesome 6.5.0 and Google Fonts (Plus Jakarta Sans, IBM Plex Sans) via CDN
- Service worker (`sw.js`, currently v2.0.0) + web app manifest for offline use and installability

## Project structure

```
CjayBudgets/
├── index.html    # App shell: bottom nav, FAB, modal, toast
├── app.js        # All app logic: entries, budgets, envelopes, savings,
│                 #   search/filter, Drive sync, backup/restore, printing
├── styles.css    # All styling, including dark/light themes
├── sw.js         # Service worker (offline cache, update notifications)
├── manifest.json # PWA manifest (name, icons, standalone display)
├── icon.svg      # App icon
└── README.md     # This file
```

## Status

Actively used by its author; the most recent commit at the time of writing was 1 October 2026. Data is stored locally in the browser, so clearing browser data without a backup or Drive sync will lose it — export a backup from Settings every so often.
