---
"@elabs-ai/components-ui": minor
---

`AppShell` no longer drops its navigation below the `md` breakpoint. A `sidebar` without a drawer of its own, such as a plain `<nav>`, now gets a menu button at the start of the top bar that opens it in a drawer. A `<Sidebar>` keeps its own drawer and gets no second one. The new `mobileNav` prop replaces the button (for example with `<SidebarTrigger />`); pass `mobileNav={null}` if your top bar already opens a plain navigation on phones, or it will show two buttons. Above `md` nothing changes. Closing the mobile drawer of a `<Sidebar>` now also returns focus to the control that opened it.
