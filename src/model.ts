export const categories = [
  "Frühstück",
  "Vorspeisen",
  "Hauptgerichte",
  "Beilagen",
  "Suppen",
  "Salate",
  "Desserts",
  "Backen",
  "Snacks",
  "Getränke",
  "Saucen & Dips",
  "Grundrezepte",
];
export function blank() {
  return {
    id: crypto.randomUUID() as string,
    title: "",
    image: "",
    description: "",
    tags: "",
    category: "",
    servings: 4,
    unit: "Portionen",
    prep: 0,
    cook: 0,
    rest: 0,
    ingredients: "",
    steps: "",
    notes: "",
    source: "",
    created: Date.now(),
    version: 0,
    deleted: 0,
    history: [] as string[],
  };
}
export type Recipe = ReturnType<typeof blank>;
export const duration = (r: Recipe) => +r.prep + +r.cook + +r.rest;
export const lines = (s: string) =>
  s
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
export const tags = (r: Recipe) =>
  r.tags
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
const fractions: Record<string, number> = {
  "½": 0.5,
  "¼": 0.25,
  "¾": 0.75,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
};
function number(s: string): number {
  const part = s.split(" ").pop()!;
  if (s.includes(" ")) return Number(s.split(" ")[0]) + number(part);
  if (part in fractions) return fractions[part];
  if (s.includes("/")) return Number(s.split("/")[0]) / Number(s.split("/")[1]);
  return Number(s.replace(",", "."));
}
function format(n: number) {
  for (const [sign, v] of Object.entries(fractions))
    if (Math.abs((n % 1) - v) < 0.0001) return (Math.floor(n) || "") + sign;
  return n.toLocaleString("de-DE", { maximumFractionDigits: 3 });
}
export function ingredient(raw: string, ratio = 1) {
  const s = raw.replace(/^[-•*]\s+/, "").replace(/(\d)([½¼¾⅓⅔])/g, "$1 $2");
  const m = s.match(
    /^((?:\d+ )?(?:\d+\/\d+|[½¼¾⅓⅔])|\d+(?:[.,]\d+)?)(?:\s*[-–]\s*(\d+(?:[.,]\d+)?))?\s*(?:(kg|g|ml|l|el|tl|prise[n]?|dose[n]?|stück|päckchen|bund|zehe[n]?)\.?\s+|\s+)(.+)$/i,
  );
  if (!m) return { name: s, amount: "" };
  let nums = [number(m[1]) * ratio];
  if (m[2]) nums.push(number(m[2]) * ratio);
  if (nums.some((n) => !Number.isFinite(n))) return { name: s, amount: "" };
  let unit = m[3] || "";
  const u = unit.toLowerCase();
  if (["ml", "g"].includes(u) && nums[0] >= 1000) {
    unit = u === "g" ? "kg" : "l";
    nums = nums.map((n) => n / 1000);
  }
  if (["kg", "l"].includes(u) && nums[0] < 1) {
    unit = u === "kg" ? "g" : "ml";
    nums = nums.map((n) => n * 1000);
  }
  return {
    name: m[4],
    amount: (nums.map(format).join("–") + " " + unit).trim(),
  };
}
