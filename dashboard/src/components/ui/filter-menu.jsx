import { Check, ChevronDown, Minus } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

function FilterItem({ children, checked, onChange, indented }) {
  return <DropdownMenu.CheckboxItem checked={checked} onCheckedChange={onChange}
    onSelect={event => event.preventDefault()}
    className={cn('flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground',
      indented && 'pl-6')}>
    <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center rounded-sm border border-input">
      <DropdownMenu.ItemIndicator>
        {checked === 'indeterminate' ? <Minus size={12} /> : <Check size={12} />}
      </DropdownMenu.ItemIndicator>
    </span>
    {children}
  </DropdownMenu.CheckboxItem>
}

export function FilterMenu({ id, label, value, onValueChange, groups, placeholder, selectedLabel }) {
  const selected = new Set(value)
  const options = groups.flatMap(group => group.options)
  const summary = value.length === 0 || value.length === options.length ? placeholder
    : groups.find(({ options }) => options.length === value.length && options.every(([key]) => selected.has(key)))?.label
      || (value.length === 1 ? options.find(([key]) => selected.has(key))?.[1] : selectedLabel)

  function toggle(keys, checked) {
    const changed = new Set(keys)
    onValueChange(options.map(([key]) => key).filter(key => changed.has(key) ? checked : selected.has(key)))
  }

  return <div className="grid min-w-0 gap-1">
    <Label id={id + '-label'} htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger id={id} aria-labelledby={id + '-label ' + id + '-selection'}
        className="flex h-9 w-full min-w-0 items-center justify-between gap-1.5 rounded-md border border-input bg-background px-2 text-left text-xs shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span id={id + '-selection'} className="truncate">{summary}</span>
        <ChevronDown className="size-4 shrink-0 opacity-60" aria-hidden="true" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="start" sideOffset={4} collisionPadding={8}
          className="z-50 max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-[var(--radix-dropdown-menu-trigger-width)] overflow-y-auto rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md">
          {groups.map((group, index) => {
            const keys = group.options.map(([key]) => key)
            const count = keys.filter(key => selected.has(key)).length
            const checked = count === keys.length ? true : count ? 'indeterminate' : false
            return <DropdownMenu.Group key={group.id} aria-label={group.label}>
              {index > 0 && <DropdownMenu.Separator className="my-1 border-t border-border" />}
              {group.label && <FilterItem checked={checked} onChange={next => toggle(keys, next)}>
                <span className="font-medium">{group.label}</span>
              </FilterItem>}
              {group.options.map(([key, text, Icon]) => <FilterItem key={key} checked={selected.has(key)}
                onChange={next => toggle([key], next)} indented={Boolean(group.label)}>
                {Icon && <Icon size={14} aria-hidden="true" />}{text}
              </FilterItem>)}
            </DropdownMenu.Group>
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  </div>
}
