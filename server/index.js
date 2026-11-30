import "dotenv/config";
import express from "express";
import cors from "cors";
import { GoogleGenAI } from "@google/genai";

const app = express();
const port = Number(process.env.PORT) || 5000;

app.use(cors({ origin: ["http://localhost:5173", "http://127.0.0.1:5173"] }));
app.use(express.json({ limit: "10kb" }));

app.get("/api/health", (_request, response) => {
  response.json({ status: "ok" });
});

app.post("/api/insights", async (request, response) => {
  const { totals } = request.body || {};
  const numericFields = ["confirmedIncome", "totalExpenses", "availableBalance", "currentMonthIncome"];
  if (!totals || typeof totals !== "object" || numericFields.some((field) => !Number.isFinite(totals[field]))) {
    return response.status(400).json({ error: "Provide aggregated numeric financial totals." });
  }
  const categories = totals.expenseCategories || {};
  if (typeof categories !== "object" || Array.isArray(categories) ||
      Object.entries(categories).some(([key, value]) => typeof key !== "string" || !Number.isFinite(value))) {
    return response.status(400).json({ error: "Expense categories must contain numeric totals only." });
  }
  if (!process.env.GEMINI_API_KEY) {
    return response.status(503).json({ error: "Gemini is not configured. Use the offline budget tips instead." });
  }

  const categorySummary = Object.entries(categories)
    .map(([category, amount]) => `${category}: ₹${Math.round(amount)}`)
    .join(", ") || "No category totals recorded";
  const prompt = [
    "You are a kind, practical budgeting assistant for an Indian gig worker. Give 3 concise, non-judgmental tips.",
    "Include one practical budgeting idea, one way to prepare for a low-income month, and one achievable savings suggestion.",
    "Use the supplied aggregated totals only. Do not make investment, credit-score, or guaranteed-outcome claims.",
    "Use rupees. Keep the answer friendly, clear, and under 140 words.",
    `Confirmed income total: ₹${Math.round(totals.confirmedIncome)}.`,
    `Expense total: ₹${Math.round(totals.totalExpenses)}.`,
    `Available balance: ₹${Math.round(totals.availableBalance)}.`,
    `Current-month income: ₹${Math.round(totals.currentMonthIncome)}.`,
    `Expense category totals: ${categorySummary}.`
  ].join("\n");

  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const result = await ai.models.generateContent({ model: "gemini-2.5-flash", contents: prompt });
    const insights = result.text;
    if (!insights) return response.status(502).json({ error: "Gemini returned no budgeting suggestions." });
    return response.json({ insights });
  } catch (error) {
    console.error("Gemini insights request failed:", error.message);
    return response.status(502).json({ error: "Gemini could not generate insights right now." });
  }
});

app.listen(port, () => {
  console.log(`IncomeShield API listening at http://localhost:${port}`);
});
