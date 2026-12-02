// npm run build = sestaveni do dist/, ktere servuje backend; npm run dev = vyvojovy server, /api posila na backend
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": "http://127.0.0.1:5002" } },
})
