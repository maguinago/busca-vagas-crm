import { Check, ChevronDown, ChevronUp } from 'lucide-react'
import { Select as Primitive } from 'radix-ui'

export function Select({ id, label, value, onValueChange, options, disabled }) {
  return <Primitive.Root value={value} onValueChange={onValueChange} disabled={disabled}>
    <Primitive.Trigger id={id} aria-label={label} className="flex h-9 w-full min-w-0 items-center justify-between gap-1.5 rounded-md border border-input bg-background px-2 text-left text-xs shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 [&>span:first-child]:truncate">
      <Primitive.Value />
      <Primitive.Icon asChild><ChevronDown className="size-4 shrink-0 opacity-60" /></Primitive.Icon>
    </Primitive.Trigger>
    <Primitive.Portal>
      <Primitive.Content position="popper" align="start" sideOffset={4} className="z-50 max-h-[var(--radix-select-content-available-height)] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-md border border-border bg-popover text-popover-foreground shadow-md">
        <Primitive.ScrollUpButton className="flex justify-center"><ChevronUp className="size-4" /></Primitive.ScrollUpButton>
        <Primitive.Viewport className="p-1">
          {options.map(([key, text, Icon]) => <Primitive.Item key={key} value={key}
            className="relative flex cursor-default select-none items-center gap-2 rounded-sm py-1.5 pr-3 pl-7 text-sm outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground">
            <Primitive.ItemIndicator className="absolute left-2"><Check className="size-3.5" /></Primitive.ItemIndicator>
            <Primitive.ItemText><span className="inline-flex items-center gap-1.5">
              {Icon && <Icon className="size-3.5 shrink-0" aria-hidden="true" />}{text}
            </span></Primitive.ItemText>
          </Primitive.Item>)}
        </Primitive.Viewport>
        <Primitive.ScrollDownButton className="flex justify-center"><ChevronDown className="size-4" /></Primitive.ScrollDownButton>
      </Primitive.Content>
    </Primitive.Portal>
  </Primitive.Root>
}
