# IncomeShield AI

**IncomeShield AI** is a beginner-friendly financial planning app for gig workers, including delivery partners, cab and auto drivers, freelancers, and part-time workers. It helps track income and expenses, understand cash flow, and plan for lower-income months.

## Features

- **Personal workspaces:** Sign in with a profile or use the one-click Ravi Kumar demo. Each profile's data is stored separately in the browser.
- **Income and expense tracking:** Add transactions manually or import selected rows from a CSV.
- **Dashboard and analysis:** Review totals, remaining balance, an experimental income stability indicator, charts, and category summaries.
- **CSV import and export:** Review and select credit and debit rows before importing; export a calculated cash-and-percentage summary.
- **Planning tools:** Explore reduced-income scenarios and track an emergency savings goal.
- **Budget assistant:** Get practical tips from Gemini when configured, or use the built-in offline advisor.

## Requirements

- Node.js 18 or later
- npm
- (Optional) A Google Gemini API key for AI-generated budgeting tips

## Run locally

Clone the repository and install the frontend and backend dependencies:

```sh
git clone https://github.com/roopaprakash376-svg/Income-Shield-AI.git
cd Income-Shield-AI
npm install --prefix client
npm install --prefix server
```

### Configure the backend

Create `server/.env` from the example file.

PowerShell:

```powershell
Copy-Item server\.env.example server\.env
notepad server\.env
```

macOS/Linux:

```sh
cp server/.env.example server/.env
```

Set the environment values in `server/.env`:

```dotenv
GEMINI_API_KEY=your_google_gemini_api_key
PORT=5000
```

Keep the API key private. `server/.env` is ignored by Git and must not be committed. If you leave `GEMINI_API_KEY` empty, the app uses its offline budgeting tips.

### Start the app

Run each command in its own terminal from the project root:

```sh
npm run dev:server
```

```sh
npm run dev:client
```

Open the Vite URL shown in the client terminal (normally `http://localhost:5173`). The backend health endpoint is `http://localhost:5000/api/health`.

## CSV format

CSV files should contain these column headers:

```csv
Date,Description,Type,Amount
2026-11-28,Delivery earnings,Credit,800
2026-11-28,Food expenses,Debit,150
```

The app reads and processes CSV files in the browser. Review the rows and choose which credits and debits to import. Duplicate rows are skipped, and debit descriptions are assigned to an expense category.

## Privacy and demo notes

- This is a local hackathon demo, not a production banking or authentication service.
- Login profiles and financial data are saved in browser `localStorage`; the login form is not a secure authentication system.
- CSV files are processed in the browser and are not sent to Gemini.
- The AI budget assistant sends aggregated financial totals and expense-category totals to the backend; it does not send profile details or raw CSV rows.
- The income stability indicator is experimental and is not an official credit score.
- Use **1-Click Demo Login** to load the fictional Ravi Kumar demo workspace. Regular profiles start with their own separate workspace.

## Project structure

```text
client/                 React, Vite, Chart.js, and app styles
  src/
    data/sampleData.js  Demo transactions and sample CSV
server/                 Express API and Gemini integration
  .env.example          Environment variable template
```

## Useful commands

```sh
npm run dev:client
npm run dev:server
npm --prefix client run build
```
