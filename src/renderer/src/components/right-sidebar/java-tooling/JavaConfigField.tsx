export const javaConfigInputClass =
  'h-7 w-full rounded-md border border-input bg-transparent px-2 text-xs outline-none placeholder:text-muted-foreground focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60'

export function JavaConfigField({
  label,
  children
}: {
  label: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <label className="grid grid-cols-[112px_minmax(0,1fr)] items-center gap-2">
      <span className="text-right text-[11px] text-muted-foreground">{label}</span>
      {children}
    </label>
  )
}
