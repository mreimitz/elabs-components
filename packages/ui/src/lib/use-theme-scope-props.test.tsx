import { useState, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider, useTheme, type ThemeProviderProps } from "@elabs-ai/components-tokens";
import { AlertDialog, AlertDialogContent, AlertDialogTitle } from "../components/alert-dialog";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "../components/context-menu";
import { Dialog, DialogContent, DialogTitle } from "../components/dialog";
import { Drawer, DrawerContent, DrawerTitle } from "../components/drawer";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "../components/dropdown-menu";
import { LocaleProvider } from "../components/locale-provider";
import {
  Menubar,
  MenubarContent,
  MenubarMenu,
  MenubarSub,
  MenubarSubContent,
  MenubarSubTrigger,
  MenubarTrigger,
} from "../components/menubar";
import { Popover, PopoverContent, PopoverTrigger } from "../components/popover";
import { Select, SelectContent, SelectTrigger } from "../components/select";
import { Sheet, SheetContent, SheetTitle } from "../components/sheet";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../components/tooltip";

const NO_STORAGE = {
  storageKey: null,
  motionStorageKey: null,
  decorationStorageKey: null,
  densityStorageKey: null,
  registerStorageKey: null,
} satisfies Partial<ThemeProviderProps>;

/** A page region themed by its own provider: the pattern `attributeTarget` documents. */
function Region({ children, ...props }: Partial<ThemeProviderProps> & { children: ReactNode }) {
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  return (
    <div ref={setTarget} data-testid="region">
      {target ? (
        <ThemeProvider {...NO_STORAGE} defaultTheme="dark" {...props} attributeTarget={target}>
          {children}
        </ThemeProvider>
      ) : null}
    </div>
  );
}

beforeAll(() => {
  // vaul captures the pointer and reads the transform; jsdom has neither.
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.scrollIntoView ??= () => {};
});

afterEach(() => {
  cleanup();
  for (const { name } of [...document.documentElement.attributes])
    document.documentElement.removeAttribute(name);
});

/** Every portalled overlay, open, with the elements it paints. */
const OVERLAYS: { name: string; ui: ReactElement; painted: string[]; open?: () => void }[] = [
  {
    name: "Dialog",
    painted: ["[data-slot=dialog-content]", "[data-slot=dialog-overlay]"],
    ui: (
      <Dialog defaultOpen>
        <DialogContent data-testid="content" aria-describedby={undefined}>
          <DialogTitle>Title</DialogTitle>
        </DialogContent>
      </Dialog>
    ),
  },
  {
    name: "AlertDialog",
    painted: ["[data-slot=alert-dialog-content]", "[data-slot=alert-dialog-overlay]"],
    ui: (
      <AlertDialog defaultOpen>
        <AlertDialogContent data-testid="content" aria-describedby={undefined}>
          <AlertDialogTitle>Title</AlertDialogTitle>
        </AlertDialogContent>
      </AlertDialog>
    ),
  },
  {
    name: "Sheet",
    painted: ["[data-slot=sheet-content]", "[data-slot=sheet-overlay]"],
    ui: (
      <Sheet defaultOpen>
        <SheetContent data-testid="content" aria-describedby={undefined}>
          <SheetTitle>Title</SheetTitle>
        </SheetContent>
      </Sheet>
    ),
  },
  {
    name: "Drawer",
    painted: ["[data-slot=drawer-content]", "[data-slot=drawer-overlay]"],
    ui: (
      <Drawer open shouldScaleBackground={false}>
        <DrawerContent data-testid="content" aria-describedby={undefined}>
          <DrawerTitle>Title</DrawerTitle>
        </DrawerContent>
      </Drawer>
    ),
  },
  {
    name: "Popover",
    painted: ["[data-slot=popover-content]"],
    ui: (
      <Popover defaultOpen>
        <PopoverTrigger>Open</PopoverTrigger>
        <PopoverContent data-testid="content">Body</PopoverContent>
      </Popover>
    ),
  },
  {
    name: "DropdownMenu and its submenu",
    painted: ["[data-testid=content]", "[data-slot=dropdown-menu-sub-content]"],
    open: () => fireEvent.keyDown(screen.getByText("More"), { key: "ArrowRight" }),
    ui: (
      <DropdownMenu defaultOpen>
        <DropdownMenuTrigger>Open</DropdownMenuTrigger>
        <DropdownMenuContent data-testid="content">
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>More</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>Body</DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuContent>
      </DropdownMenu>
    ),
  },
  {
    name: "ContextMenu",
    painted: ["[data-slot=context-menu-content]"],
    open: () => fireEvent.contextMenu(screen.getByText("Area")),
    ui: (
      <ContextMenu>
        <ContextMenuTrigger>Area</ContextMenuTrigger>
        <ContextMenuContent data-testid="content">Body</ContextMenuContent>
      </ContextMenu>
    ),
  },
  {
    name: "Menubar",
    painted: ["[data-slot=menubar-content]"],
    ui: (
      <Menubar defaultValue="file">
        <MenubarMenu value="file">
          <MenubarTrigger>File</MenubarTrigger>
          <MenubarContent data-testid="content">Body</MenubarContent>
        </MenubarMenu>
      </Menubar>
    ),
  },
  {
    name: "ContextMenu submenu",
    painted: ["[data-slot=context-menu-sub-content]"],
    open: () => {
      fireEvent.contextMenu(screen.getByText("Area"));
      fireEvent.keyDown(screen.getByText("More"), { key: "ArrowRight" });
    },
    ui: (
      <ContextMenu>
        <ContextMenuTrigger>Area</ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuSub>
            <ContextMenuSubTrigger>More</ContextMenuSubTrigger>
            <ContextMenuSubContent>Body</ContextMenuSubContent>
          </ContextMenuSub>
        </ContextMenuContent>
      </ContextMenu>
    ),
  },
  {
    name: "Menubar submenu",
    painted: ["[data-slot=menubar-sub-content]"],
    open: () => fireEvent.keyDown(screen.getByText("More"), { key: "ArrowRight" }),
    ui: (
      <Menubar defaultValue="file">
        <MenubarMenu value="file">
          <MenubarTrigger>File</MenubarTrigger>
          <MenubarContent>
            <MenubarSub>
              <MenubarSubTrigger>More</MenubarSubTrigger>
              <MenubarSubContent>Body</MenubarSubContent>
            </MenubarSub>
          </MenubarContent>
        </MenubarMenu>
      </Menubar>
    ),
  },
  {
    name: "Select",
    painted: ["[data-testid=content]"],
    ui: (
      <Select defaultOpen>
        <SelectTrigger aria-label="Pick" />
        <SelectContent data-testid="content">Body</SelectContent>
      </Select>
    ),
  },
  {
    name: "Tooltip",
    painted: ["[data-slot=tooltip-content]"],
    ui: (
      <TooltipProvider>
        <Tooltip defaultOpen>
          <TooltipTrigger>Open</TooltipTrigger>
          <TooltipContent data-testid="content">Body</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    ),
  },
];

const SCOPE_ATTRIBUTES = [
  "data-theme",
  "data-density",
  "data-decoration",
  "data-motion-pref",
  "data-register",
];

describe("overlays opened inside a themed region", () => {
  it.each(OVERLAYS)("$name takes the region's theme and dials", ({ ui, painted, open }) => {
    render(
      <Region
        defaultDensity="compact"
        defaultDecoration={4}
        defaultMotionPreference="reduced"
        tokenOverrides={{ "--primary": "rgb(1, 2, 3)" }}
      >
        {ui}
      </Region>,
    );
    open?.();
    const region = screen.getByTestId("region");
    for (const selector of painted) {
      const element = document.querySelector<HTMLElement>(selector);
      expect(element, selector).not.toBeNull();
      // Still on the body: no ancestor of the region can clip or stack over it.
      expect(region.contains(element)).toBe(false);
      for (const attribute of SCOPE_ATTRIBUTES) {
        expect(element!.getAttribute(attribute), `${selector} ${attribute}`).toBe(
          region.getAttribute(attribute),
        );
      }
      expect(element).toHaveAttribute("data-theme", "dark");
      expect(element!.style.getPropertyValue("--primary")).toBe("rgb(1, 2, 3)");
    }
  });

  it.each(OVERLAYS)("$name is unchanged under an app-level provider", ({ ui, painted, open }) => {
    render(
      <ThemeProvider {...NO_STORAGE} defaultTheme="dark" defaultDensity="compact">
        {ui}
      </ThemeProvider>,
    );
    open?.();
    for (const selector of painted) {
      const element = document.querySelector(selector);
      expect(element, selector).not.toBeNull();
      for (const attribute of SCOPE_ATTRIBUTES) expect(element).not.toHaveAttribute(attribute);
    }
  });

  it("follows a theme change while the overlay is open", () => {
    function Toggle() {
      const { setTheme } = useTheme();
      return <button onClick={() => setTheme("light")}>Light</button>;
    }
    render(
      <Region>
        <Popover defaultOpen>
          <PopoverTrigger>Open</PopoverTrigger>
          <PopoverContent data-testid="content">
            <Toggle />
          </PopoverContent>
        </Popover>
      </Region>,
    );
    expect(screen.getByTestId("content")).toHaveAttribute("data-theme", "dark");
    act(() => screen.getByText("Light").click());
    expect(screen.getByTestId("content")).toHaveAttribute("data-theme", "light");
  });

  it("a region inside a region uses its own theme and keeps the outer density", () => {
    render(
      <Region defaultDensity="compact" tokenOverrides={{ "--primary": "rgb(1, 2, 3)" }}>
        <Region defaultTheme="light">
          <Popover defaultOpen>
            <PopoverTrigger>Open</PopoverTrigger>
            <PopoverContent data-testid="content">Body</PopoverContent>
          </Popover>
        </Region>
      </Region>,
    );
    const content = screen.getByTestId("content");
    expect(content).toHaveAttribute("data-theme", "light");
    expect(content).toHaveAttribute("data-density", "compact");
    // The inner theme block redeclares every token, so outer overrides end there.
    expect(content.style.getPropertyValue("--primary")).toBe("");
  });

  it("takes the direction of the LocaleProvider it was opened in", () => {
    render(
      <Region>
        <LocaleProvider locale="ar-EG" dir="rtl">
          <Sheet defaultOpen>
            <SheetContent data-testid="content" aria-describedby={undefined}>
              <SheetTitle>Title</SheetTitle>
            </SheetContent>
          </Sheet>
        </LocaleProvider>
      </Region>,
    );
    expect(screen.getByTestId("content")).toHaveAttribute("dir", "rtl");
  });

  it("the caller's own attributes and style win", () => {
    render(
      <Region tokenOverrides={{ "--primary": "rgb(1, 2, 3)" }}>
        <Popover defaultOpen>
          <PopoverTrigger>Open</PopoverTrigger>
          <PopoverContent data-testid="content" data-theme="light" style={{ opacity: 0.5 }}>
            Body
          </PopoverContent>
        </Popover>
      </Region>,
    );
    const content = screen.getByTestId("content");
    expect(content).toHaveAttribute("data-theme", "light");
    expect(content.style.opacity).toBe("0.5");
    expect(content.style.getPropertyValue("--primary")).toBe("rgb(1, 2, 3)");
  });

  it("a modal still hides the rest of the page, the region included", () => {
    render(
      <>
        <p data-testid="page">Page</p>
        <Region>
          <Dialog defaultOpen>
            <DialogContent data-testid="content" aria-describedby={undefined}>
              <DialogTitle>Title</DialogTitle>
              <Popover defaultOpen>
                <PopoverTrigger>Open</PopoverTrigger>
                <PopoverContent data-testid="nested">Body</PopoverContent>
              </Popover>
            </DialogContent>
          </Dialog>
        </Region>
      </>,
    );
    const hidden = (id: string) => screen.getByTestId(id).closest("[aria-hidden=true]") !== null;
    expect(hidden("page")).toBe(true);
    expect(hidden("region")).toBe(true);
    expect(hidden("content")).toBe(false);
  });
});
