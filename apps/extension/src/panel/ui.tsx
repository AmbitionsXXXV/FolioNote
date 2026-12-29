import { Button, ToggleButton } from "@heroui/react"
import { StarIcon } from "@hugeicons-pro/core-stroke-rounded"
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
  ...props
}: {
  label: string
  icon: IconSvgElement
} & Omit<ComponentProps<typeof Button>, "children">) {
  return (
    <Button aria-label={label} isIconOnly size="lg" variant="ghost" {...props}>
      <Icon icon={icon} />
    </Button>
  )
}

/** Saved or not: the star fills in instead of getting a background. */
export function StarToggle({
  isSelected,
  label,
  onChange
}: {
  isSelected: boolean
  label: string
  onChange: () => void
}) {
  return (
    <ToggleButton
      aria-label={label}
      className={`w-10 shrink-0 bg-transparent ${isSelected ? "text-accent" : "text-muted"}`}
      isIconOnly
      isSelected={isSelected}
      onChange={onChange}
      size="lg"
      variant="ghost"
    >
      <Icon filled={isSelected} icon={StarIcon} />
    </ToggleButton>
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
