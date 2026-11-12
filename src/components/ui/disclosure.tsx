import { Collapsible } from "@base-ui/react/collapsible";
import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import type { ReactNode } from "react";

import { Icon, type IconData } from "../icon.js";

/** A bordered row that opens to reveal more: advanced options kept out of the way. */
export function Disclosure({ icon, title, optional, description, children, defaultOpen = false }: { readonly icon?: IconData | undefined; readonly title: ReactNode; readonly optional?: ReactNode; readonly description?: ReactNode; readonly children: ReactNode; readonly defaultOpen?: boolean }) {
  return (
    <Collapsible.Root defaultOpen={defaultOpen} className="rounded-lg shadow-[inset_0_0_0_1px_var(--color-line)]">
      <Collapsible.Trigger className="group flex w-full items-center gap-3 rounded-lg px-3.5 py-3 text-left text-13 outline-none active:scale-none focus-visible:shadow-focus">
        {icon ? <Icon icon={icon} size={16} className="text-mute-2" /> : null}
        <span className="min-w-0 flex-1">
          <b className="block font-medium text-ink-2">
            {title}
            {optional ? <span className="ml-2 font-normal text-faint">{optional}</span> : null}
          </b>
          {description ? <small className="mt-0.5 block text-12 text-mute-2">{description}</small> : null}
        </span>
        <Icon icon={ArrowDown01Icon} size={15} className="text-faint transition-transform duration-150 -rotate-90 group-data-[panel-open]:rotate-0" />
      </Collapsible.Trigger>
      <Collapsible.Panel className="h-[var(--collapsible-panel-height)] overflow-hidden transition-[height] duration-150 ease-out data-ending-style:h-0 data-starting-style:h-0 [&[hidden]:not([hidden='until-found'])]:hidden">
        <div className="grid gap-3 border-t border-line-2 px-3.5 pt-3 pb-3.5">{children}</div>
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}
