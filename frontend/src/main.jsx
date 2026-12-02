import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import App from "./App.jsx"
import "./style.css"

document.documentElement.style.colorScheme = localStorage.theme ?? "" // vzhled vybrany v uctu, jinak podle systemu
createRoot(document.getElementById("root")).render(<StrictMode><App /></StrictMode>)
