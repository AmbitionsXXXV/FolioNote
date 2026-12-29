const prefersDark = matchMedia("(prefers-color-scheme: dark)")

/** The design tokens switch on a class; the panel follows the system. */
export function followSystemTheme(): void {
  const apply = () => {
    const { classList } = document.documentElement
    classList.toggle("dark", prefersDark.matches)
    classList.toggle("light", !prefersDark.matches)
  }
  apply()
  prefersDark.addEventListener("change", apply)
}
