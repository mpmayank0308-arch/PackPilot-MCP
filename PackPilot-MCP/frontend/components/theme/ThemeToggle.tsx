"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "./ThemeProvider";

export default function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  return (
    <button
      type="button"
      className={`theme-toggle ${compact ? "theme-toggle-compact" : ""}`}
      onClick={toggleTheme}
      aria-label={isDark ? "Switch to light mode" : "Switch to obsidian dark mode"}
      title={isDark ? "Switch to Daylight (White · Green · Cyan · Light Brown)" : "Switch to Obsidian Dark"}
    >
      <span className="theme-toggle-icon" aria-hidden="true">
        {isDark ? <Sun size={14} /> : <Moon size={14} />}
      </span>
      <span className="theme-toggle-label">
        {isDark ? "Obsidian" : "Daylight"}
      </span>
      <span className="theme-toggle-pill" aria-hidden="true">
        {isDark ? "DARK" : "LIGHT"}
      </span>
    </button>
  );
}
