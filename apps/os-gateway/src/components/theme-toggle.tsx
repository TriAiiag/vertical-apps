"use client"

import * as React from "react"
import { Moon, Sun } from "lucide-react"
import { useTheme } from "next-themes"

export function ThemeToggle() {
    const { theme, setTheme } = useTheme()
    const [mounted, setMounted] = React.useState(false)

    React.useEffect(() => {
        setMounted(true)
    }, [])

    if (!mounted) {
        return (
            <button className="flex items-center justify-center w-9 h-9 rounded-full bg-emerald-100 dark:bg-emerald-800/80 border border-emerald-200 dark:border-emerald-700 transition-colors">
                <Sun className="h-4 w-4 text-emerald-600 dark:hidden" />
                <Moon className="h-4 w-4 text-emerald-200 hidden dark:block" />
                <span className="sr-only">Toggle theme</span>
            </button>
        )
    }

    return (
        <button
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            className="flex items-center justify-center w-9 h-9 rounded-full bg-emerald-100 dark:bg-emerald-800/80 border border-emerald-200 dark:border-emerald-700 hover:bg-emerald-200 dark:hover:bg-emerald-700 transition-colors"
        >
            <Sun className="h-4 w-4 text-emerald-600 dark:hidden" />
            <Moon className="h-4 w-4 text-emerald-200 hidden dark:block" />
            <span className="sr-only">Toggle theme</span>
        </button>
    )
}
