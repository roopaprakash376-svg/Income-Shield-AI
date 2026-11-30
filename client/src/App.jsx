import { useEffect, useMemo, useState } from "react";
import {
  Bar, Doughnut, Line
} from "react-chartjs-2";
import {
  Chart as ChartJS, CategoryScale, LinearScale, BarElement, PointElement,
  LineElement, ArcElement, Tooltip, Legend, Filler
} from "chart.js";
import { createDemoData, SAMPLE_CSV } from "./data/sampleData.js";

ChartJS.register(CategoryScale, LinearScale, BarElement, PointElement, LineElement, ArcElement, Tooltip, Legend, Filler);

const PROFILE_STORAGE_KEY = "incomeshield-ai-profile-v1";
const DATA_STORAGE_PREFIX = "incomeshield_data_";
const DEMO_EMAIL = "ravi.demo@incomeshield.local";
const GIG_ROLES = ["Food Delivery Partner", "Cab / Auto Driver", "Freelancer", "Part-Time Worker"];
const EXPENSE_CATEGORIES = ["Food", "Rent", "Fuel and transportation", "Mobile recharge", "Vehicle maintenance", "Other expenses"];
const NAV_ITEMS = [
  ["home", "Home", "⌂"],
  ["dashboard", "Dashboard", "▦"],
  ["income", "Income tracker", "↗"],
  ["expenses", "Expense tracker", "↙"],
  ["csv", "Smart CSV upload", "⇧"],
  ["analysis", "Financial analysis", "◔"],
  ["simulator", "Low-income simulator", "◉"],
  ["assistant", "AI budget assistant", "✧"],
  ["savings", "Savings planner", "◎"]
];

const money = (value) => `₹${Math.round(Number(value) || 0).toLocaleString("en-IN")}`;
const today = () => new Date().toISOString().slice(0, 10);
const makeId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const getInitials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "IS";
const createEmptyData = () => ({
  incomes: [],
  expenses: [],
  importedRows: [],
  savings: { target: 0, current: 0, contribution: 0 }
});
const dataStorageKey = (profile) => `${DATA_STORAGE_PREFIX}${profile.email.trim().toLowerCase()}`;
const loadProfile = () => {
  try {
    const saved = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!saved) return null;
    const profile = JSON.parse(saved);
    if (typeof profile.name !== "string" || !profile.name.trim() ||
        typeof profile.email !== "string" || !GIG_ROLES.includes(profile.gigRole)) return null;
    const isDemo = typeof profile.isDemo === "boolean"
      ? profile.isDemo
      : profile.email.trim().toLowerCase() === DEMO_EMAIL;
    return { ...profile, isDemo };
  } catch {
    return null;
  }
};
const loadData = (profile) => {
  const initialData = profile?.isDemo ? createDemoData() : createEmptyData();
  if (!profile) return initialData;
  try {
    const saved = localStorage.getItem(dataStorageKey(profile));
    if (!saved) return initialData;
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed.incomes) || !Array.isArray(parsed.expenses) || !Array.isArray(parsed.importedRows)) return initialData;
    const incomes = parsed.incomes;
    const expenses = parsed.expenses;
    const importedRows = parsed.importedRows
      .filter((row) => row.type === "debit" || (row.type === "credit" && row.confirmed))
      .map((row) => ({ ...row, origin: "CSV" }));
    const incomeIds = new Set(incomes.map((row) => row.id));
    const expenseIds = new Set(expenses.map((row) => row.id));
    const importedIncomes = importedRows
      .filter((row) => row.type === "credit" && !incomeIds.has(row.id))
      .map((row) => ({
        id: row.id,
        date: row.date,
        amount: row.amount,
        source: row.description,
        frequency: "CSV import",
        origin: "CSV",
        confirmed: true
      }));
    const importedExpenses = importedRows
      .filter((row) => row.type === "debit" && !expenseIds.has(row.id))
      .map((row) => ({
        id: row.id,
        date: row.date,
        amount: row.amount,
        category: row.category || "Other expenses",
        note: row.description,
        origin: "CSV"
      }));
    return {
      ...initialData,
      ...parsed,
      incomes: [...incomes, ...importedIncomes],
      expenses: [...expenses, ...importedExpenses],
      importedRows,
      savings: { ...initialData.savings, ...parsed.savings }
    };
  } catch {
    return initialData;
  }
};

function sum(rows) {
  return rows.reduce((total, row) => total + Number(row.amount || 0), 0);
}

function percentageOf(amount, totalIncome) {
  return totalIncome === 0 ? 0 : (amount / totalIncome) * 100;
}

function formatPercent(amount, totalIncome) {
  return `${percentageOf(amount, totalIncome).toFixed(2)}%`;
}

function groupAmounts(rows, getLabel) {
  const amounts = new Map();
  rows.forEach((row) => {
    const label = getLabel(row) || "Other";
    amounts.set(label, (amounts.get(label) || 0) + Number(row.amount || 0));
  });
  return [...amounts.entries()].sort((first, second) => second[1] - first[1]);
}

function csvCell(value) {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

function currentMonth(date) {
  return date && date.slice(0, 7) === today().slice(0, 7);
}

function csvRows(text) {
  text = text.replace(/^\uFEFF/, "");
  const records = [];
  let row = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"' && quoted && text[index + 1] === '"') {
      value += '"';
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(value.trim());
      value = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      row.push(value.trim());
      if (row.some((cell) => cell !== "")) records.push(row);
      row = [];
      value = "";
      if (char === "\r" && text[index + 1] === "\n") index += 1;
    } else {
      value += char;
    }
  }
  row.push(value.trim());
  if (row.some((cell) => cell !== "")) records.push(row);
  if (quoted) throw new Error("The CSV contains an unclosed quoted field.");
  if (records.length < 2) throw new Error("Add a header row and at least one transaction.");

  const headers = records[0].map((header) => header.trim().toLowerCase());
  const required = ["date", "description", "type", "amount"];
  if (required.some((header) => !headers.includes(header))) {
    throw new Error("Required columns are Date, Description, Type, and Amount.");
  }
  const positions = Object.fromEntries(required.map((header) => [header, headers.indexOf(header)]));
  return records.slice(1).map((cells, index) => {
    const rawDate = cells[positions.date];
    const description = cells[positions.description];
    const rawType = (cells[positions.type] || "").toLowerCase();
    const amount = Number(cells[positions.amount]);
    const isoDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawDate || "");
    const parsedDate = rawDate ? new Date(rawDate) : null;
    if (!rawDate || !parsedDate || Number.isNaN(parsedDate.getTime()) ||
        (isoDate && parsedDate.toISOString().slice(0, 10) !== rawDate)) {
      throw new Error(`Row ${index + 2}: enter a valid date.`);
    }
    const date = isoDate
      ? rawDate
      : `${parsedDate.getFullYear()}-${String(parsedDate.getMonth() + 1).padStart(2, "0")}-${String(parsedDate.getDate()).padStart(2, "0")}`;
    if (!description) throw new Error(`Row ${index + 2}: description cannot be empty.`);
    if (!["credit", "debit"].includes(rawType)) throw new Error(`Row ${index + 2}: Type must be Credit or Debit.`);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error(`Row ${index + 2}: Amount must be greater than zero.`);
    const lowered = description.toLowerCase();
    const category = lowered.includes("food") || lowered.includes("meal") ? "Food"
      : lowered.includes("rent") ? "Rent"
        : lowered.includes("fuel") || lowered.includes("transport") ? "Fuel and transportation"
          : lowered.includes("mobile") || lowered.includes("recharge") || lowered.includes("data") ? "Mobile recharge"
            : lowered.includes("vehicle") || lowered.includes("repair") || lowered.includes("maintenance") ? "Vehicle maintenance"
              : "Other expenses";
    return { id: makeId(), date, description, type: rawType, amount, category, selected: false };
  });
}

function duplicateKey(row) {
  const descriptor = row.type === "debit"
    ? (row.category || row.description || "")
    : (row.source || row.description || "");
  return `${row.date}|${row.type}|${Number(row.amount).toFixed(2)}|${descriptor.trim().toLowerCase()}`;
}

function PageHeading({ eyebrow, title, description, action }) {
  return <div className="page-heading">
    <div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1>{description && <p>{description}</p>}</div>
    {action}
  </div>;
}

function EmptyState({ children }) {
  return <div className="empty-state">{children}</div>;
}

function TransactionTable({ rows, empty = "Nothing to show yet." }) {
  if (!rows.length) return <EmptyState>{empty}</EmptyState>;
  return <div className="table-scroll"><table>
    <thead><tr><th>Date</th><th>Description</th><th>Type</th><th>Amount</th><th>Origin</th></tr></thead>
    <tbody>{rows.map((row) => {
      const credit = row.type === "credit" || row.kind === "income";
      const title = credit ? (row.description || row.source || "Income") : (row.description || row.category || "Expense");
      return <tr key={row.id}>
        <td>{row.date}</td><td><strong>{title}</strong>{row.note && <small>{row.note}</small>}</td>
        <td><span className={`tag ${credit ? "tag-income" : "tag-expense"}`}>{credit ? "Income" : "Expense"}</span>
          {credit && row.confirmed === false && <small className="pending-label">Not confirmed as gig income</small>}</td>
        <td className={credit ? "positive" : "negative"}>{credit ? "+" : "−"}{money(row.amount)}</td>
        <td><span className={`origin-badge ${row.origin === "CSV" ? "csv-origin" : ""}`}>{row.origin || "Manual"}</span></td>
      </tr>;
    })}</tbody>
  </table></div>;
}

function LoginPage({ onLogin }) {
  const [error, setError] = useState("");

  function submitLogin(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") || "").trim();
    const email = String(form.get("email") || "").trim();
    const password = String(form.get("password") || "");
    const gigRole = String(form.get("gigRole") || "");
    if (!name || !email || !password || !GIG_ROLES.includes(gigRole)) {
      setError("Please complete each field to continue.");
      return;
    }
    onLogin({ name, email, gigRole });
  }

  return <main className="login-screen">
    <section className="login-showcase">
      <div className="brand-lockup login-brand">
        <span className="brand-symbol">✦</span><span className="brand-type">IncomeShield<small>AI FINANCIAL COMPANION</small></span>
      </div>
      <div className="login-story">
        <div className="eyebrow"><span className="live-dot" /> MADE FOR YOUR WORKING LIFE</div>
        <h1>Your work is<br />unpredictable.<br /><span>Your money plan<br />doesn’t have to be.</span></h1>
        <p>A calmer way to track your gig income, prepare for slower weeks, and grow a little breathing room.</p>
        <div className="login-story-card"><div className="login-story-icon">◈</div><div><strong>Your money. Your pace.</strong><span>Private-by-design planning for people who keep things moving.</span></div><span className="login-card-spark">✦</span></div>
      </div>
      <div className="login-decoration login-decoration-one" /><div className="login-decoration login-decoration-two" />
      <div className="login-showcase-footer">BUILT FOR DELIVERY PARTNERS, DRIVERS & FREELANCERS</div>
    </section>
    <section className="login-form-side">
      <div className="login-form-card">
        <div className="eyebrow">WELCOME TO YOUR FINANCIAL CO-PILOT</div>
        <h2>Let’s get started.</h2>
        <p className="login-intro">Create your local demo profile to step inside IncomeShield AI.</p>
        <button className="button button-primary demo-login-button" type="button" onClick={() => onLogin({
          name: "Ravi Kumar",
          email: DEMO_EMAIL,
          gigRole: "Food Delivery Partner",
          isDemo: true
        })}>
          <span className="demo-button-icon">⚡</span>
          <span><strong>1-Click Demo Login (Ravi Kumar - Food Delivery Partner)</strong><small>Skip setup and explore the demo instantly</small></span>
          <span className="demo-button-arrow">→</span>
        </button>
        <div className="login-divider"><span>or create your profile</span></div>
        <form className="login-form" onSubmit={submitLogin}>
          <label htmlFor="login-name">Full Name<input id="login-name" name="name" type="text" autoComplete="name" placeholder="Your full name" maxLength="80" required /></label>
          <label htmlFor="login-email">Email or Username<input id="login-email" name="email" type="text" autoComplete="username" placeholder="Email address or username" maxLength="120" required /></label>
          <label htmlFor="login-password">App Password<input id="login-password" name="password" type="password" autoComplete="current-password" placeholder="Enter an app password" required /></label>
          <label htmlFor="login-role">Work Category<select id="login-role" name="gigRole" defaultValue="" required><option value="" disabled>Select your work</option>{GIG_ROLES.map((role) => <option value={role} key={role}>{role}</option>)}</select></label>
          {error && <div className="login-error" role="alert">{error}</div>}
          <button className="button button-primary login-submit" type="submit">Continue to IncomeShield <span>→</span></button>
        </form>
        <div className="login-privacy"><span>◈</span><p><strong>Private by design.</strong> This demo saves your profile on this device only. Your password is never saved or sent anywhere.</p></div>
      </div>
      <div className="login-copyright">INCOMESHIELD AI <span>·</span> YOUR DATA STAYS YOURS</div>
    </section>
  </main>;
}

export default function App() {
  const [profile, setProfile] = useState(loadProfile);
  const [data, setData] = useState(() => loadData(profile));
  const [page, setPage] = useState("home");
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState("");

  useEffect(() => {
    if (!profile) return;
    localStorage.setItem(dataStorageKey(profile), JSON.stringify(data));
  }, [data, profile]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(""), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  const confirmedIncomes = useMemo(() => data.incomes.filter((row) => row.confirmed !== false), [data.incomes]);
  const allExpenses = data.expenses;
  const totalIncome = sum(confirmedIncomes);
  const totalExpenses = sum(allExpenses);
  const balance = totalIncome - totalExpenses;
  const calculatedSummaryRows = [
    ...groupAmounts(confirmedIncomes, (row) => row.source).map(([label, amount]) => ({
      type: "Income",
      label,
      amount,
      percentage: percentageOf(amount, totalIncome)
    })),
    ...groupAmounts(allExpenses, (row) => row.category).map(([label, amount]) => ({
      type: "Expenditure",
      label,
      amount,
      percentage: percentageOf(amount, totalIncome)
    })),
    { type: "Summary", label: "Total Income", amount: totalIncome, percentage: percentageOf(totalIncome, totalIncome) },
    { type: "Summary", label: "Total Expenditure", amount: totalExpenses, percentage: percentageOf(totalExpenses, totalIncome) },
    { type: "Summary", label: "Remaining Amount", amount: balance, percentage: percentageOf(balance, totalIncome) }
  ];
  const monthlyIncome = sum(confirmedIncomes.filter((row) => currentMonth(row.date)));
  const monthlyExpenses = allExpenses.filter((row) => currentMonth(row.date));
  const essentials = sum(monthlyExpenses.filter((row) => ["Food", "Rent", "Fuel and transportation", "Mobile recharge", "Vehicle maintenance"].includes(row.category)));
  const stability = (() => {
    const daily = Object.values(confirmedIncomes.reduce((groups, row) => {
      groups[row.date] = (groups[row.date] || 0) + Number(row.amount);
      return groups;
    }, {}));
    if (daily.length < 2) return 50;
    const average = daily.reduce((total, value) => total + value, 0) / daily.length;
    const variance = daily.reduce((total, value) => total + ((value - average) ** 2), 0) / daily.length;
    return Math.max(0, Math.min(100, Math.round(100 - (Math.sqrt(variance) / average) * 100)));
  })();

  function updateSavings(field, value) {
    setData((current) => ({ ...current, savings: { ...current.savings, [field]: Math.max(0, Number(value) || 0) } }));
  }

  function addIncome(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const amount = Number(form.get("amount"));
    if (!Number.isFinite(amount) || amount <= 0) {
      setToast("Enter an income amount greater than zero.");
      return;
    }
    const income = {
      id: makeId(), date: form.get("date"), amount, source: form.get("source").trim(),
      frequency: form.get("frequency"), origin: "Manual", confirmed: true
    };
    setData((current) => ({ ...current, incomes: [income, ...current.incomes] }));
    event.currentTarget.reset();
    event.currentTarget.elements.date.value = today();
    setToast("Income added to your tracker.");
  }

  function addExpense(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const amount = Number(form.get("amount"));
    if (!Number.isFinite(amount) || amount <= 0) {
      setToast("Enter an expense amount greater than zero.");
      return;
    }
    const expense = {
      id: makeId(), date: form.get("date"), amount, category: form.get("category"),
      note: form.get("note").trim(), origin: "Manual"
    };
    setData((current) => ({ ...current, expenses: [expense, ...current.expenses] }));
    event.currentTarget.reset();
    event.currentTarget.elements.date.value = today();
    setToast("Expense added to your tracker.");
  }

  function choosePage(key) {
    setPage(key);
    setMenuOpen(false);
  }

  function login(userProfile) {
    const savedProfile = {
      name: userProfile.name.trim(),
      email: userProfile.email.trim(),
      gigRole: userProfile.gigRole,
      isDemo: userProfile.isDemo === true
    };
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(savedProfile));
    setData(loadData(savedProfile));
    setProfile(savedProfile);
    setPage("home");
  }

  function logout() {
    localStorage.removeItem(PROFILE_STORAGE_KEY);
    setProfile(null);
    setData(createEmptyData());
    setPage("home");
  }

  const allTransactions = useMemo(() => [
    ...data.incomes.map((row) => ({ ...row, type: "credit", description: row.source })),
    ...data.expenses.map((row) => ({ ...row, type: "debit", description: row.category }))
  ].sort((a, b) => b.date.localeCompare(a.date)), [data]);
  const pageName = NAV_ITEMS.find(([key]) => key === page)?.[1] || "Home";

  function downloadCalculatedCsv() {
    const records = [
      ["Type", "Line item", "Cash (₹)", "% of Total Income"],
      ...calculatedSummaryRows.map((row) => [
        row.type,
        row.label,
        Number(row.amount).toFixed(2),
        row.percentage.toFixed(2)
      ])
    ];
    const content = `\uFEFF${records.map((record) => record.map(csvCell).join(",")).join("\r\n")}`;
    const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const fileName = profile.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "user";
    link.href = url;
    link.download = `${fileName}-calculated-summary.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    setToast("Calculated summary CSV downloaded.");
  }

  function renderHome() {
    return <>
      <section className="hero-panel">
        <div className="hero-content">
          <div className="eyebrow"><span className="live-dot" /> YOUR FINANCIAL CO-PILOT</div>
          <h1>Make every hard-earned<br /><span>rupee go further.</span></h1>
          <p>One calm place to track gig income, plan for quieter weeks, and build a safety net — at your own pace.</p>
          <div className="hero-actions">
            <button className="button button-primary" onClick={() => choosePage("dashboard")}>Explore my dashboard <span>→</span></button>
            <button className="button button-quiet" onClick={() => choosePage("income")}>Add today's income <span>↗</span></button>
            <button className="button button-quiet" onClick={() => choosePage("csv")}>Upload financial CSV <span>⇧</span></button>
          </div>
          <div className="hero-trust"><span>✦</span> Your data stays in this browser. You’re in control.</div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="orb orb-one" /><div className="orb orb-two" />
          <div className="float-card balance-float"><span className="float-icon">↗</span><div><small>INCOME THIS MONTH</small><strong>{money(monthlyIncome)}</strong></div><span className="up-pill">Tracked</span></div>
          <div className="float-card shield-float"><div className="shield-mark">✦</div><div><small>YOUR STABILITY SCORE</small><strong>{stability}<em>/100</em></strong></div></div>
          <div className="float-card goal-float"><div className="goal-ring"><span>₹</span></div><div><small>SAVINGS GOAL</small><strong>{money(data.savings.current)}</strong><small>of {money(data.savings.target)} saved</small></div></div>
          <div className="sparkle sparkle-a">✳</div><div className="sparkle sparkle-b">✦</div>
        </div>
      </section>
      <section className="welcome-strip">
        <div className="avatar">{getInitials(profile.name)}</div><div><strong>Welcome back, {profile.name}</strong><span>{profile.gigRole} · Your finances, at a glance</span></div>
        <div className="welcome-stat"><span>Available balance</span><strong>{money(balance)}</strong></div>
      </section>
      <div className="section-title-row"><div><div className="eyebrow">A LITTLE MORE FINANCIAL PEACE</div><h2>Built around your working life</h2></div></div>
      <div className="feature-grid">
        <button className="feature-card" onClick={() => choosePage("income")}><span className="feature-icon purple">↗</span><strong>Track what you earn</strong><span>Keep daily and weekly gig income in one simple view.</span><b>Open income tracker <i>→</i></b></button>
        <button className="feature-card" onClick={() => choosePage("simulator")}><span className="feature-icon blue">◌</span><strong>Prepare for a slower month</strong><span>See how a quieter week might affect your balance.</span><b>Try the simulator <i>→</i></b></button>
        <button className="feature-card" onClick={() => choosePage("savings")}><span className="feature-icon green">◎</span><strong>Grow a safety net</strong><span>Set a reachable emergency savings goal, step by step.</span><b>Plan your savings <i>→</i></b></button>
      </div>
      <div className="home-note"><span>✧</span><div><strong>Designed for real gig work.</strong><p>Delivery partners, cab drivers and freelancers all deserve a clearer picture of what's coming in and going out.</p></div><button className="text-button" onClick={() => choosePage("analysis")}>See financial analysis →</button></div>
    </>;
  }

  function renderDashboard() {
    const cards = [
      { title: "Total confirmed income", value: money(totalIncome), share: `${formatPercent(totalIncome, totalIncome)} of income`, detail: "Manual + confirmed CSV gig income", icon: "↗", tone: "purple" },
      { title: "Total expenses", value: money(totalExpenses), share: `${formatPercent(totalExpenses, totalIncome)} of income`, detail: `${data.expenses.length} recorded transactions`, icon: "↙", tone: "rose" },
      { title: "Available balance", value: money(balance), share: `${formatPercent(balance, totalIncome)} of income`, detail: "Confirmed income minus expenses", icon: "◈", tone: "blue" },
      { title: "Income stability", value: stability, share: "/100", detail: "Experimental indicator · not a credit score", icon: "✧", tone: "green", score: true }
    ];
    return <>
      <PageHeading eyebrow="YOUR MONEY, AT A GLANCE" title="Financial dashboard" description="A clear snapshot of your income, expenses and what’s left." action={<button className="button button-outline" onClick={() => choosePage("income")}>＋ Add income</button>} />
      <div className="summary-grid">{cards.map((card) => <div className="summary-card" key={card.title}>
        <div className={`summary-icon ${card.tone}`}>{card.icon}</div><span>{card.title}</span>
        <div className="summary-value-row"><strong className={card.score ? "score-value" : ""}>{card.value}</strong><span className={card.score ? "score-out-of" : "summary-share"}>{card.share}</span></div>
        <small>{card.detail}</small>
      </div>)}</div>
      <div className="notice-banner"><span>✦</span><p><strong>A note on your stability indicator:</strong> This experimental score uses the variation in your recorded daily income. It is for planning and awareness only — it is <b>not</b> an official credit score or financial recommendation.</p></div>
      <section className="panel calculated-summary-panel">
        <div className="panel-heading"><div><h2>Calculated Summary Table</h2><p>Income sources and expenditure categories as a share of your total confirmed income.</p></div><button className="button button-outline" onClick={downloadCalculatedCsv}>↓ Download Calculated CSV</button></div>
        <div className="table-scroll"><table className="calculated-summary-table"><thead><tr><th>Category / line item</th><th>Cash (₹)</th><th>% of Total Income</th></tr></thead><tbody>
          {calculatedSummaryRows.map((row, index) => <tr key={`${row.type}-${row.label}-${index}`} className={row.type === "Summary" ? "calculated-total-row" : ""}>
            <td><span>{row.label}</span>{row.type !== "Summary" && <small>{row.type}</small>}</td>
            <td className={row.label === "Remaining Amount" && row.amount < 0 ? "negative" : ""}>{money(row.amount)}</td>
            <td>{row.percentage.toFixed(2)}%</td>
          </tr>)}
        </tbody></table></div>
      </section>
      <section className="panel">
        <div className="panel-heading"><div><h2>Recent transactions</h2><p>Manual entries and imported CSV activity, together.</p></div><button className="text-button" onClick={() => choosePage("csv")}>Import a CSV →</button></div>
        <TransactionTable rows={allTransactions.slice(0, 10)} empty="Your transactions will show up here once you add them." />
      </section>
    </>;
  }

  function renderIncome() {
    const rows = [...data.incomes].sort((a, b) => b.date.localeCompare(a.date));
    return <>
      <PageHeading eyebrow="EVERY SHIFT COUNTS" title="Income tracker" description="Add what you earn, whenever you earn it." />
      <div className="two-column-layout">
        <section className="panel form-panel"><div className="panel-heading"><div><h2>Add income</h2><p>Keep a record of every payout.</p></div><span className="panel-icon purple">↗</span></div>
          <form onSubmit={addIncome} className="data-form">
            <label>Date<input type="date" name="date" defaultValue={today()} required /></label>
            <label>Amount (₹)<input type="number" name="amount" min="1" step="0.01" placeholder="e.g. 850" required /></label>
            <label>Income source<input type="text" name="source" placeholder="e.g. Food delivery" required /></label>
            <label>Frequency<select name="frequency" defaultValue="Daily"><option>Daily</option><option>Weekly</option><option>Monthly</option></select></label>
            <button className="button button-primary full-button" type="submit">＋ Save income</button>
          </form>
        </section>
        <section className="panel"><div className="panel-heading"><div><h2>Your income history</h2><p>{rows.filter((row) => row.origin !== "CSV").length} manual · {rows.filter((row) => row.origin === "CSV").length} CSV imports</p></div></div><TransactionTable rows={rows.map((row) => ({ ...row, type: "credit", description: `${row.source} · ${row.frequency}` }))} empty="Your income history will appear here." /></section>
      </div>
    </>;
  }

  function renderExpenses() {
    const rows = [...data.expenses].sort((a, b) => b.date.localeCompare(a.date));
    return <>
      <PageHeading eyebrow="SMALL COSTS ADD UP" title="Expense tracker" description="Know where your money goes, without the judgement." />
      <div className="two-column-layout">
        <section className="panel form-panel"><div className="panel-heading"><div><h2>Add an expense</h2><p>Record a cost from your day.</p></div><span className="panel-icon rose">↙</span></div>
          <form onSubmit={addExpense} className="data-form">
            <label>Date<input type="date" name="date" defaultValue={today()} required /></label>
            <label>Category<select name="category" defaultValue="Food">{EXPENSE_CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></label>
            <label>Amount (₹)<input type="number" name="amount" min="1" step="0.01" placeholder="e.g. 150" required /></label>
            <label>Note <span className="optional">(optional)</span><input type="text" name="note" placeholder="Add a short note" /></label>
            <button className="button button-primary full-button" type="submit">＋ Save expense</button>
          </form>
        </section>
        <section className="panel"><div className="panel-heading"><div><h2>Your expense history</h2><p>{rows.filter((row) => row.origin !== "CSV").length} manual · {rows.filter((row) => row.origin === "CSV").length} CSV imports</p></div></div><TransactionTable rows={rows.map((row) => ({ ...row, type: "debit", description: row.category }))} empty="Your expense history will appear here." /></section>
      </div>
    </>;
  }

  function renderCsv() {
    return <CsvPage data={data} setData={setData} setToast={setToast} />;
  }

  function renderAnalysis() {
    const monthKeys = [...new Set([...confirmedIncomes, ...allExpenses].map((row) => row.date.slice(0, 7)))].sort().slice(-6);
    const monthLabel = (key) => new Date(`${key}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
    const incomeByMonth = monthKeys.map((month) => sum(confirmedIncomes.filter((row) => row.date.startsWith(month))));
    const expenseByMonth = monthKeys.map((month) => sum(allExpenses.filter((row) => row.date.startsWith(month))));
    const categoryTotals = EXPENSE_CATEGORIES.map((category) => sum(allExpenses.filter((row) => row.category === category)));
    const categoryBreakdown = EXPENSE_CATEGORIES
      .map((category, index) => ({ category, amount: categoryTotals[index] }))
      .filter((row) => row.amount > 0);
    const lastDays = [...new Set(confirmedIncomes.map((row) => row.date))].sort().slice(-10);
    const incomeTrend = lastDays.map((date) => sum(confirmedIncomes.filter((row) => row.date === date)));
    const chartOptions = {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { labels: { color: "#b8c0d5", usePointStyle: true, boxWidth: 8, font: { family: "DM Sans" } } } },
      scales: { x: { ticks: { color: "#8690aa" }, grid: { display: false } }, y: { ticks: { color: "#8690aa", callback: (value) => `₹${Number(value).toLocaleString("en-IN")}` }, grid: { color: "rgba(151,164,196,.1)" } } }
    };
    return <>
      <PageHeading eyebrow="SPOT THE PATTERNS" title="Financial analysis" description="A visual look at how income and expenses move over time." />
      <div className="chart-grid">
        <section className="panel chart-panel"><div className="panel-heading"><div><h2>Income vs. expenses</h2><p>Monthly totals · confirmed income only</p></div></div><div className="chart-wrap"><Bar data={{ labels: monthKeys.map(monthLabel), datasets: [
          { label: "Income", data: incomeByMonth, backgroundColor: "#8d76ff", borderRadius: 7 },
          { label: "Expenses", data: expenseByMonth, backgroundColor: "#ff829c", borderRadius: 7 }
        ] }} options={chartOptions} /></div></section>
        <section className="panel chart-panel"><div className="panel-heading"><div><h2>Expense categories</h2><p>All recorded expenses · percentage of income</p></div></div><div className="chart-wrap doughnut-wrap"><Doughnut data={{ labels: EXPENSE_CATEGORIES, datasets: [{ data: categoryTotals, backgroundColor: ["#927dff", "#4b8cff", "#4dd6b0", "#ffcb70", "#ff829c", "#a9b5ca"], borderWidth: 0, hoverOffset: 6 }] }} options={{ responsive: true, maintainAspectRatio: false, cutout: "70%", plugins: { legend: { position: "bottom", labels: { color: "#b8c0d5", usePointStyle: true, padding: 14, font: { family: "DM Sans", size: 10 } } } } }} /></div>
          <div className="category-breakdown">{categoryBreakdown.length ? categoryBreakdown.map((row) => <div className="category-breakdown-row" key={row.category}><span>{row.category}</span><strong>{money(row.amount)}</strong><small>{formatPercent(row.amount, totalIncome)}</small></div>) : <p className="category-breakdown-empty">Add expenses to see a category breakdown.</p>}</div>
        </section>
        <section className="panel chart-panel trend-panel"><div className="panel-heading"><div><h2>Income trend</h2><p>Daily confirmed income · last 10 earning days</p></div></div><div className="chart-wrap"><Line data={{ labels: lastDays.map((date) => new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })), datasets: [{ label: "Income", data: incomeTrend, borderColor: "#8d76ff", backgroundColor: "rgba(141,118,255,.13)", fill: true, tension: 0.4, pointBackgroundColor: "#b7aaff", pointRadius: 4 }] }} options={chartOptions} /></div></section>
      </div>
    </>;
  }

  function renderSimulator() {
    return <Simulator monthlyIncome={monthlyIncome} essentials={essentials} />;
  }

  function renderAssistant() {
    return <Assistant totalIncome={totalIncome} totalExpenses={totalExpenses} balance={balance} monthlyIncome={monthlyIncome} allExpenses={allExpenses} />;
  }

  function renderSavings() {
    const target = Number(data.savings.target);
    const current = Number(data.savings.current);
    const contribution = Number(data.savings.contribution);
    const progress = target > 0 ? Math.min(100, (current / target) * 100) : 0;
    const months = target <= 0 ? null : target <= current ? 0 : contribution > 0 ? Math.ceil((target - current) / contribution) : null;
    return <>
      <PageHeading eyebrow="A BUFFER FOR THE UNEXPECTED" title="Emergency savings planner" description="A small, steady cushion can make an uncertain month feel more manageable." />
      <div className="savings-layout">
        <section className="panel form-panel"><div className="panel-heading"><div><h2>Your savings plan</h2><p>Change these numbers whenever life changes.</p></div><span className="panel-icon green">◎</span></div>
          <div className="data-form">
            <label>Target savings goal (₹)<input type="number" min="0" value={data.savings.target} onChange={(event) => updateSavings("target", event.target.value)} /></label>
            <label>Current savings (₹)<input type="number" min="0" value={data.savings.current} onChange={(event) => updateSavings("current", event.target.value)} /></label>
            <label>Monthly contribution (₹)<input type="number" min="0" value={data.savings.contribution} onChange={(event) => updateSavings("contribution", event.target.value)} /></label>
          </div>
        </section>
        <section className="panel savings-progress-panel"><div className="eyebrow">YOUR SAFETY NET</div><h2>{money(current)} <span>of {money(target)}</span></h2><div className="progress-track"><div className="progress-fill" style={{ width: `${progress}%` }} /></div><div className="progress-meta"><span>{Math.round(progress)}% of your goal</span><span>{money(Math.max(0, target - current))} to go</span></div>
          <div className="savings-callout"><span className="feature-icon green">✦</span><div><strong>{months === 0 ? "You’ve reached your goal!" : months === null ? target <= 0 ? "Set a savings goal to start" : "Choose a monthly contribution" : `${months} ${months === 1 ? "month" : "months"} to your goal`}</strong><p>{months === 0 ? "That’s a wonderful milestone. You can set a new goal any time." : months === null ? target <= 0 ? "Add a target and monthly contribution to begin your personal savings plan." : "Any amount, even a small one, helps you build a buffer." : `At ${money(contribution)} each month, you’re building a helpful cushion one step at a time.`}</p></div></div>
          <p className="small-disclaimer">This estimate assumes the same contribution each month and does not include interest.</p>
        </section>
      </div>
    </>;
  }

  if (!profile) return <LoginPage onLogin={login} />;

  const pageContent = {
    home: renderHome, dashboard: renderDashboard, income: renderIncome, expenses: renderExpenses,
    csv: renderCsv, analysis: renderAnalysis, simulator: renderSimulator, assistant: renderAssistant, savings: renderSavings
  }[page]();

  return <div className="app-shell">
    <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
      <button className="brand-lockup" onClick={() => choosePage("home")} aria-label="IncomeShield home"><span className="brand-symbol">✦</span><span className="brand-type">IncomeShield<small>AI FINANCIAL COMPANION</small></span></button>
      <div className="profile-card"><div className="avatar">{getInitials(profile.name)}</div><div><strong>{profile.name}</strong><span>{profile.gigRole}</span></div><span className="profile-chevron">⌄</span></div>
      <div className="nav-label">YOUR WORKSPACE</div>
      <nav className="main-nav" aria-label="Main navigation">
        {NAV_ITEMS.map(([key, label, icon]) => <button key={key} className={`nav-item ${page === key ? "active" : ""}`} onClick={() => choosePage(key)}><span className="nav-icon">{icon}</span><span>{label}</span>{key === "assistant" && <span className="nav-new">AI</span>}</button>)}
      </nav>
      <div className="sidebar-bottom">
        <div className="privacy-card"><span>◈</span><div><strong>Your data stays yours</strong><p>Saved securely in this browser.</p></div></div>
        {profile.isDemo
          ? <button className="reset-button" onClick={() => {
            if (window.confirm("Reset all entries and restore Ravi’s demo data? This cannot be undone.")) {
              setData(createDemoData());
              setToast("Demo data restored.");
            }
          }}><span>↺</span> Reset Demo Data</button>
          : <button className="reset-button" onClick={() => {
            if (window.confirm("Clear all incomes, expenses, imported transactions and savings goals for your account? This cannot be undone.")) {
              localStorage.removeItem(dataStorageKey(profile));
              setData(createEmptyData());
              setToast("Your personal workspace has been cleared.");
            }
          }}><span>⌫</span> Clear My Data</button>}
        <button className="logout-button" onClick={logout}><span>⇥</span> Logout</button>
        <div className="sidebar-version">INCOMESHIELD AI <span>·</span> DEMO</div>
      </div>
    </aside>
    {menuOpen && <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}
    <main className="main-area">
      <header className="topbar"><button className="mobile-menu" onClick={() => setMenuOpen(true)} aria-label="Open navigation">☰</button><div className="breadcrumb">Workspace <span>/</span> <strong>{pageName}</strong></div><div className="topbar-right"><span className="privacy-indicator"><i /> Private demo data</span><div className="user-header-badge"><div className="top-avatar">{getInitials(profile.name)}</div><div className="user-header-copy"><strong>{profile.name}</strong><span>{profile.gigRole}</span></div></div></div></header>
      <div className="page-content">{pageContent}<footer className="page-footer"><span>IncomeShield AI <i>·</i> Your data stays in this browser</span><span>Built for the people who keep things moving. <b>✦</b></span></footer></div>
    </main>
    {toast && <div className="toast" role="status"><span>✓</span>{toast}</div>}
  </div>;
}

function CsvPage({ data, setData, setToast }) {
  const [preview, setPreview] = useState([]);
  const [error, setError] = useState("");
  const [fileName, setFileName] = useState("");
  const existingKeys = useMemo(() => {
    const manual = [
      ...data.incomes.map((row) => ({ ...row, type: "credit", description: row.source })),
      ...data.expenses.map((row) => ({ ...row, type: "debit", description: row.category })),
      ...data.importedRows
    ];
    return new Set(manual.map(duplicateKey));
  }, [data]);
  const markedDuplicate = (row, index) => existingKeys.has(duplicateKey(row)) || preview.slice(0, index).some((other) => duplicateKey(other) === duplicateKey(row));
  const validRows = preview.filter((row, index) => !markedDuplicate(row, index));
  const credits = validRows.filter((row) => row.type === "credit");
  const debits = validRows.filter((row) => row.type === "debit");
  const selectedRows = validRows.filter((row) => row.selected);
  const selectedCredits = selectedRows.filter((row) => row.type === "credit");
  const selectedDebits = selectedRows.filter((row) => row.type === "debit");
  const totalCredits = sum(credits);
  const totalDebits = sum(debits);
  const previewSummaryRows = [
    ...groupAmounts(credits, (row) => row.description).map(([label, amount]) => ({
      type: "Income",
      label,
      amount,
      percentage: percentageOf(amount, totalCredits)
    })),
    ...groupAmounts(debits, (row) => row.category).map(([label, amount]) => ({
      type: "Expenditure",
      label,
      amount,
      percentage: percentageOf(amount, totalCredits)
    })),
    { type: "Summary", label: "Total Income", amount: totalCredits, percentage: percentageOf(totalCredits, totalCredits) },
    { type: "Summary", label: "Total Expenditure", amount: totalDebits, percentage: percentageOf(totalDebits, totalCredits) },
    { type: "Summary", label: "Remaining Amount", amount: totalCredits - totalDebits, percentage: percentageOf(totalCredits - totalDebits, totalCredits) }
  ];

  function loadCsv(text, name) {
    try {
      const rows = csvRows(text);
      setPreview(rows);
      setFileName(name);
      setError("");
    } catch (issue) {
      setPreview([]);
      setFileName("");
      setError(issue.message);
    }
  }

  async function onFileChange(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setError("Please choose a .csv file.");
      setPreview([]);
      return;
    }
    try {
      loadCsv(await file.text(), file.name);
    } catch {
      setError("The selected file could not be read. Please try another CSV.");
      setPreview([]);
    }
  }

  function mergeRows() {
    if (!selectedRows.length) {
      setToast("Select at least one income or expenditure row to import.");
      return;
    }
    const incomeRows = selectedCredits.map((row) => ({
      id: row.id,
      date: row.date,
      amount: row.amount,
      source: row.description,
      frequency: "CSV import",
      origin: "CSV",
      confirmed: true
    }));
    const expenseRows = selectedDebits.map((row) => ({
      id: row.id,
      date: row.date,
      amount: row.amount,
      category: row.category,
      note: row.description,
      origin: "CSV"
    }));
    const importLog = selectedRows.map((row) => ({
      ...row,
      origin: "CSV",
      confirmed: row.type === "credit"
    }));
    setData((current) => ({
      ...current,
      incomes: [...incomeRows, ...current.incomes],
      expenses: [...expenseRows, ...current.expenses],
      importedRows: [...importLog, ...current.importedRows]
    }));
    setPreview([]);
    setFileName("");
    setToast(`Added ${incomeRows.length} income and ${expenseRows.length} expenditure row${expenseRows.length === 1 ? "" : "s"} to your account.`);
  }

  function togglePreview(id) {
    setPreview((rows) => rows.map((row) => row.id === id ? { ...row, selected: !row.selected } : row));
  }

  return <>
    <PageHeading eyebrow="YOUR DATA, YOUR DEVICE" title="Smart financial CSV upload" description="Import a bank or gig-work CSV. Everything is processed right here in your browser." />
    <div className="privacy-banner"><span>⌑</span><div><strong>Private by design</strong><p>Your CSV is read in this browser only. It is never sent to Gemini or any server.</p></div></div>
    <section className="panel csv-upload-panel">
      <div className="panel-heading"><div><h2>Import transactions</h2><p>Use a CSV with Date, Description, Type and Amount columns.</p></div><span className="panel-icon blue">⇧</span></div>
      <div className="upload-actions">
        <label className="file-drop"><input type="file" accept=".csv,text/csv" onChange={onFileChange} /><span className="upload-icon">⇧</span><strong>{fileName || "Choose a CSV file"}</strong><span>Click to browse · .csv files only</span></label>
        <div className="sample-choice"><span>Want to see how it works?</span><button className="button button-outline" onClick={() => loadCsv(SAMPLE_CSV, "Sample food delivery transactions.csv")}>Load sample food delivery CSV</button><small>Includes ₹2,400 credits and ₹600 debits.</small></div>
      </div>
      {error && <div className="inline-error" role="alert">{error}</div>}
      {preview.length > 0 && <>
        <div className="csv-summary-grid">
          <div><span>Total credits</span><strong className="positive">{money(totalCredits)} <small>{formatPercent(totalCredits, totalCredits)}</small></strong><small>{selectedCredits.length} selected for income</small></div>
          <div><span>Total debits</span><strong className="negative">{money(totalDebits)} <small>{formatPercent(totalDebits, totalCredits)}</small></strong><small>{selectedDebits.length} selected for expenditure</small></div>
          <div><span>Net difference</span><strong>{money(totalCredits - totalDebits)} <small>{formatPercent(totalCredits - totalDebits, totalCredits)}</small></strong><small>Credits minus debits</small></div>
        </div>
        <section className="csv-calculated-summary">
          <h3>Calculated Summary Table</h3>
          <div className="table-scroll"><table className="calculated-summary-table"><thead><tr><th>Category / line item</th><th>Cash (₹)</th><th>% of Total Income</th></tr></thead><tbody>
            {previewSummaryRows.map((row, index) => <tr key={`${row.type}-${row.label}-${index}`} className={row.type === "Summary" ? "calculated-total-row" : ""}>
              <td><span>{row.label}</span>{row.type !== "Summary" && <small>{row.type}</small>}</td>
              <td className={row.label === "Remaining Amount" && row.amount < 0 ? "negative" : ""}>{money(row.amount)}</td>
              <td>{row.percentage.toFixed(2)}%</td>
            </tr>)}
          </tbody></table></div>
          <p className="csv-percent-note">Percentages use total valid CSV credits as the income baseline. Duplicate rows are excluded; only selected rows are imported.</p>
        </section>
        <div className="confirm-note"><span>✓</span><p><strong>Choose the rows to add to your account.</strong> Select the credits you want counted as income and the debits you want counted as expenditure. Debits are automatically categorized.</p></div>
        <div className="table-scroll"><table className="csv-table"><thead><tr><th>Import row?</th><th>Date</th><th>Description</th><th>Type</th><th>Category</th><th>Cash (₹)</th><th>% of income</th></tr></thead><tbody>
          {preview.map((row, index) => {
            const duplicate = markedDuplicate(row, index);
            return <tr key={row.id} className={duplicate ? "duplicate-row" : ""}>
              <td><label className="check-label"><input type="checkbox" checked={Boolean(row.selected)} disabled={duplicate} onChange={() => togglePreview(row.id)} /><span>Select</span></label></td>
              <td>{row.date}</td><td><strong>{row.description}</strong>{duplicate && <small className="duplicate-label">Duplicate — won’t be imported</small>}</td>
              <td><span className={`tag ${row.type === "credit" ? "tag-income" : "tag-expense"}`}>{row.type}</span></td><td>{row.type === "debit" ? row.category : "—"}</td><td>{money(row.amount)}</td><td>{percentageOf(row.amount, totalCredits).toFixed(2)}%</td>
            </tr>;
          })}
        </tbody></table></div>
        <div className="csv-submit-row"><span>{selectedRows.length} selected · {validRows.length} available · {preview.length - validRows.length} duplicates skipped</span><button className="button button-primary" disabled={!selectedRows.length} onClick={mergeRows}>Confirm &amp; Add to My Account <span>→</span></button></div>
      </>}
    </section>
    {data.importedRows.length > 0 && <section className="panel imported-panel"><div className="panel-heading"><div><h2>CSV imports added to this account</h2><p>{data.importedRows.length} selected rows from your CSV files.</p></div></div>
      <div className="table-scroll"><table><thead><tr><th>Date</th><th>Description</th><th>Type</th><th>Category</th><th>Amount</th><th>Added to</th></tr></thead><tbody>{data.importedRows.map((row) => <tr key={row.id}><td>{row.date}</td><td>{row.description}</td><td><span className={`tag ${row.type === "credit" ? "tag-income" : "tag-expense"}`}>{row.type}</span></td><td>{row.type === "debit" ? row.category : "—"}</td><td>{money(row.amount)}</td><td>{row.type === "credit" ? "Income" : "Expenditure"}</td></tr>)}</tbody></table></div>
    </section>}
  </>;
}

function Simulator({ monthlyIncome, essentials }) {
  const [reduction, setReduction] = useState(20);
  const reduced = Math.round(monthlyIncome * (1 - reduction / 100));
  const remaining = reduced - essentials;
  const options = [10, 20, 30, 40, 50];
  return <>
    <PageHeading eyebrow="PLAN FOR THE WHAT-IFS" title="Low-income month simulator" description="Explore how a quieter month could affect the money you have for essentials." />
    <div className="simulator-layout">
      <section className="panel simulator-controls"><div className="panel-heading"><div><h2>Try a monthly income reduction</h2><p>Choose a scenario to see the difference.</p></div><span className="panel-icon purple">◉</span></div>
        <div className="reduction-options">{options.map((option) => <button key={option} className={reduction === option ? "selected" : ""} onClick={() => setReduction(option)}>{option}%</button>)}</div>
        <label className="range-label" htmlFor="reduction-range"><span>Adjust scenario</span><strong>{reduction}% less income</strong></label>
        <input id="reduction-range" className="range-input" type="range" min="10" max="50" step="10" value={reduction} onChange={(event) => setReduction(Number(event.target.value))} />
        <div className="range-endpoints"><span>10% less</span><span>50% less</span></div>
        <div className="simulator-inputs"><div><span>Normal monthly income</span><strong>{money(monthlyIncome)}</strong></div><div><span>Essential expenses</span><strong>{money(essentials)}</strong></div></div>
      </section>
      <section className="panel simulator-result"><div className="eyebrow">YOUR {reduction}% REDUCTION SCENARIO</div><div className="scenario-metric"><span>Reduced income</span><strong>{money(reduced)}</strong><small>down {money(monthlyIncome - reduced)} from normal</small></div><div className="scenario-divider" /><div className={`scenario-balance ${remaining < 0 ? "shortfall" : ""}`}><span>{remaining < 0 ? "Estimated shortfall" : "Remaining after essentials"}</span><strong>{money(Math.abs(remaining))}</strong></div>
        <div className={`impact-message ${remaining < 0 ? "impact-alert" : ""}`}><span>{remaining < 0 ? "!" : "✦"}</span><p>{remaining < 0 ? `At this reduction, your estimated income would fall short of essential costs by ${money(Math.abs(remaining))}. Consider setting aside a buffer in stronger weeks and reviewing flexible spending.` : `After essential costs, about ${money(remaining)} would remain in this scenario. Setting aside a little during stronger weeks can help smooth out the quieter ones.`}</p></div>
      </section>
    </div>
    <p className="small-disclaimer simulator-disclaimer">A planning illustration based on your recorded current-month income and expenses. Actual earnings and costs may differ; this is not financial advice.</p>
  </>;
}

function Assistant({ totalIncome, totalExpenses, balance, monthlyIncome, allExpenses }) {
  const [insights, setInsights] = useState("");
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState("");
  const categoryTotals = allExpenses.reduce((totals, row) => {
    totals[row.category] = (totals[row.category] || 0) + Number(row.amount);
    return totals;
  }, {});

  function offlineInsights() {
    const tips = [];
    if (balance < 0) tips.push(`Your recorded expenses are ${money(Math.abs(balance))} higher than confirmed income. Start by reviewing flexible costs and prioritizing essentials.`);
    else tips.push(`Your current recorded balance is ${money(balance)}. If possible, move a small amount into savings on stronger earning days.`);
    if (monthlyIncome > 0) tips.push(`Consider planning around a quieter month: setting aside 10% of this month’s ${money(monthlyIncome)} income would create a ${money(monthlyIncome * 0.1)} buffer.`);
    else tips.push("Add a few income entries to get a more useful monthly planning estimate.");
    const largest = Object.entries(categoryTotals).sort((a, b) => b[1] - a[1])[0];
    if (largest) tips.push(`${largest[0]} is your largest recorded expense category at ${money(largest[1])}. A quick weekly check-in can help you spot changes early.`);
    tips.push("Try a savings contribution that feels comfortable and repeatable—even a small, regular amount can build an emergency cushion.");
    return tips.map((tip) => `• ${tip}`).join("\n\n");
  }

  async function generateInsights() {
    setLoading(true);
    setInsights("");
    try {
      const response = await fetch("http://localhost:5000/api/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          totals: {
            confirmedIncome: Number(totalIncome),
            totalExpenses: Number(totalExpenses),
            availableBalance: Number(balance),
            currentMonthIncome: Number(monthlyIncome),
            expenseCategories: Object.fromEntries(Object.entries(categoryTotals).map(([category, amount]) => [category, Number(amount)]))
          }
        })
      });
      if (!response.ok) throw new Error(`Insight service responded with ${response.status}`);
      const result = await response.json();
      if (!result.insights || typeof result.insights !== "string") throw new Error("The insight service returned an empty response.");
      setInsights(result.insights);
      setMode("Gemini insights · aggregate totals only");
    } catch {
      setInsights(offlineInsights());
      setMode("Offline tips · no server connection needed");
    } finally {
      setLoading(false);
    }
  }

  return <>
    <PageHeading eyebrow="A FRIENDLY NUDGE, NOT A LECTURE" title="AI budget assistant" description="Practical ideas to help make your income work a little harder." />
    <section className="assistant-hero"><div className="assistant-spark">✧</div><div><div className="eyebrow">YOUR PRIVATE FINANCIAL CO-PILOT</div><h2>Small steps. More peace of mind.</h2><p>Get practical budgeting tips, ideas for quieter months, and simple ways to grow your savings.</p></div><button className="button button-primary" onClick={generateInsights} disabled={loading}>{loading ? <><span className="spinner" /> Thinking…</> : <>Get my tips <span>→</span></>}</button></section>
    <div className="ai-privacy"><span>◈</span><p><strong>Your privacy comes first.</strong> Only aggregated totals and expense category sums are sent to the local backend for Gemini. Names, notes, individual transactions and CSV files are never sent.</p></div>
    {insights ? <section className="panel insights-panel"><div className="panel-heading"><div><h2>Your money check-in</h2><p>{mode}</p></div><span className="panel-icon purple">✧</span></div><div className="insights-copy">{insights.split(/\n{2,}/).filter(Boolean).map((tip, index) => <div className="insight-item" key={`${index}-${tip.slice(0, 15)}`}><span>{String(index + 1).padStart(2, "0")}</span><p>{tip.replace(/^•\s*/, "")}</p></div>)}</div></section> : <section className="panel assistant-empty"><span className="empty-orbit">✧</span><h2>Your next money check-in is one click away.</h2><p>Your budget tips are based on your totals, never your personal details.</p></section>}
    <div className="ai-summary"><strong>What gets shared if Gemini is available?</strong><span>Income total: {money(totalIncome)}</span><span>Expense total: {money(totalExpenses)}</span><span>Available balance: {money(balance)}</span><small>Aggregated totals only · API key stays on your server</small></div>
  </>;
}
