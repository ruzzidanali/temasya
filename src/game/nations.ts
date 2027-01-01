import type { Nation } from "./types";

export const NATIONS: Nation[] = [
  { code: "MAS", name: "Malaysia", kit: ["#F7C325", "#1B2A7A", "#D6203A"] },
  { code: "INA", name: "Indonesia", kit: ["#D8232F", "#FFFFFF", "#D8232F"] },
  { code: "JPN", name: "Japan", kit: ["#FFFFFF", "#C8102E", "#C8102E"] },
  { code: "KOR", name: "South Korea", kit: ["#F4F6FB", "#0F4C9C", "#D3303F"] },
  { code: "AUS", name: "Australia", kit: ["#FFCD1C", "#0B6B3E", "#0B6B3E"] },
  { code: "IND", name: "India", kit: ["#3B9BE8", "#F58A2D", "#1F8A3E"] },
  { code: "KEN", name: "Kenya", kit: ["#1E7A35", "#1A1A1A", "#C8202B"] },
  { code: "JAM", name: "Jamaica", kit: ["#FFD21F", "#12833F", "#1A1A1A"] },
  { code: "USA", name: "United States", kit: ["#1F3A84", "#C8283C", "#FFFFFF"] },
  { code: "BRA", name: "Brazil", kit: ["#17A150", "#2350B5", "#FFDD2E"] },
  { code: "FRA", name: "France", kit: ["#2747B0", "#FFFFFF", "#E13344"] },
  { code: "GBR", name: "Great Britain", kit: ["#14275E", "#C9203A", "#FFFFFF"] },
];

export function nation(code: string): Nation {
  const found = NATIONS.find((n) => n.code === code);
  if (!found) throw new Error(`Unknown nation ${code}`);
  return found;
}
