/**
 * HeroUI Pro's Glass theme (the "FolioNote" design system's designTheme) only
 * applies under a `glass-light` / `glass-dark` class. next-themes writes one
 * value to every attribute it manages, so it can't add a second class next to
 * `light` / `dark` (and `.dark` must stay: HeroUI and our `dark:` variant read
 * it). This script mirrors the resolved mode onto the glass class.
 *
 * It's inline and rendered right after next-themes' own script, so the class
 * is set before first paint; the observer follows later theme switches.
 */
const GLASS_THEME_SCRIPT = `(() => {
  const root = document.documentElement
  const sync = () => {
    const dark = root.classList.contains("dark")
    if (!root.classList.contains(dark ? "glass-dark" : "glass-light")) {
      root.classList.remove("glass-light", "glass-dark")
      root.classList.add(dark ? "glass-dark" : "glass-light")
    }
  }
  sync()
  new MutationObserver(sync).observe(root, {
    attributeFilter: ["class"],
    attributes: true
  })
})()`

export function GlassThemeSync() {
  return (
    <script
      // biome-ignore lint/security/noDangerouslySetInnerHtml: static, first-party script; must run before paint
      dangerouslySetInnerHTML={{ __html: GLASS_THEME_SCRIPT }}
      suppressHydrationWarning
    />
  )
}
