import { cn } from "cn"

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn(
        "animate-pulse rounded-2xl bg-[linear-gradient(110deg,var(--muted)_8%,color-mix(in_oklch,var(--muted)_60%,var(--card))_18%,var(--muted)_33%)] bg-[length:200%_100%]",
        className
      )}
      {...props}
    />
  )
}

export { Skeleton }
