// npm run build = sestaveni do dist/, ktere servuje backend; npm run dev = vyvojovy server, /api posila na backend
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": "http://127.0.0.1:5002" } },
  // prohlizece s light-dark() (2024+); pro starsi by ho sestaveni prevedlo na @media a volba vzhledu v uctu by barvy neprepla
  build: { cssTarget: ["chrome123", "edge123", "firefox120", "safari17.5", "ios17.5"] },
  // npm test = testy ve slozce tests/ (Vitest), stranku nahrazuje jsdom; test, expect a vi jsou globalni
  test: { environment: "jsdom", globals: true },
})
