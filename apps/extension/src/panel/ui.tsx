import type { IconSvgElement } from "@hugeicons/react"
import { HugeiconsIcon } from "@hugeicons/react"
import type { ComponentProps, ReactNode } from "react"

const ICON_STROKE = 1.5

export function Icon({
  icon,
  size = 20,
  filled = false
}: {
  icon: IconSvgElement
  size?: number
  filled?: boolean
}) {
  return (
    <HugeiconsIcon
      aria-hidden="true"
      className={filled ? "icon-filled" : undefined}
      icon={icon}
      size={size}
      strokeWidth={ICON_STROKE}
    />
  )
}

export function IconButton({
  label,
  icon,
  filled,
  className = "",
  ...props
}: {
  label: string
  icon: IconSvgElement
  filled?: boolean
} & ComponentProps<"button">) {
  return (
    <button
      aria-label={label}
      className={`flex size-11 shrink-0 items-center justify-center rounded-lg disabled:opacity-40 ${className}`}
      type="button"
      {...props}
    >
      <Icon filled={filled} icon={icon} />
    </button>
  )
}

export function Button({
  primary = false,
  className = "",
  ...props
}: { primary?: boolean } & ComponentProps<"button">) {
  const colors = primary
    ? "bg-accent text-accent-foreground hover:bg-accent-hover"
    : "bg-default"
  return (
    <button
      className={`h-11 rounded-lg px-5 text-[15px] font-medium disabled:opacity-40 ${colors} ${className}`}
      type="button"
      {...props}
    />
  )
}

export function PageHeader({ children }: { children: ReactNode }) {
  return (
    <header className="flex h-15 shrink-0 items-center gap-1 border-b border-separator px-2">
      {children}
    </header>
  )
}

/** One centred sentence, with at most one thing to do about it. */
export function Message({
  text,
  children
}: {
  text: string
  children?: ReactNode
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <p>{text}</p>
      {children}
    </div>
  )
}
