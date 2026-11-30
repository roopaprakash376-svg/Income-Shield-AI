const incomeRows = [
  ["2026-11-30", 780, "Food delivery", "Daily"],
  ["2026-11-29", 920, "Food delivery", "Daily"],
  ["2026-11-28", 850, "Food delivery", "Daily"],
  ["2026-11-27", 1120, "Food delivery", "Daily"],
  ["2026-11-26", 760, "Food delivery", "Daily"],
  ["2026-11-25", 980, "Food delivery", "Daily"],
  ["2026-11-24", 890, "Food delivery", "Daily"],
  ["2026-11-22", 1450, "Food delivery", "Daily"],
  ["2026-11-20", 830, "Food delivery", "Daily"],
  ["2026-11-18", 1080, "Food delivery", "Daily"],
  ["2026-11-15", 900, "Food delivery", "Daily"],
  ["2026-11-12", 1220, "Food delivery", "Daily"]
];

const expenseRows = [
  ["2026-11-30", "Food", 180, "Lunch between delivery shifts"],
  ["2026-11-29", "Fuel and transportation", 350, "Bike fuel"],
  ["2026-11-28", "Mobile recharge", 249, "Monthly data pack"],
  ["2026-11-26", "Food", 160, "Meals on shift"],
  ["2026-11-25", "Vehicle maintenance", 600, "Brake service"],
  ["2026-11-23", "Rent", 5500, "Room rent"],
  ["2026-11-22", "Fuel and transportation", 400, "Bike fuel"],
  ["2026-11-20", "Food", 190, "Dinner"],
  ["2026-11-18", "Mobile recharge", 249, "Data pack"],
  ["2026-11-15", "Fuel and transportation", 350, "Bike fuel"],
  ["2026-11-12", "Other expenses", 300, "Rain poncho"]
];

export function createDemoData() {
  return {
    incomes: incomeRows.map(([date, amount, source, frequency], index) => ({
      id: `demo-income-${index}`,
      date,
      amount,
      source,
      frequency,
      origin: "Manual",
      confirmed: true
    })),
    expenses: expenseRows.map(([date, category, amount, note], index) => ({
      id: `demo-expense-${index}`,
      date,
      category,
      amount,
      note,
      origin: "Manual"
    })),
    importedRows: [],
    savings: { target: 50000, current: 8000, contribution: 3000 }
  };
}

export const SAMPLE_CSV = `Date,Description,Type,Amount
2026-11-28,Delivery earnings,Credit,800
2026-11-28,Food expenses,Debit,150
2026-11-29,Delivery earnings,Credit,900
2026-11-29,Fuel expenses,Debit,250
2026-11-30,Delivery earnings,Credit,700
2026-11-30,Mobile recharge,Debit,200`;
