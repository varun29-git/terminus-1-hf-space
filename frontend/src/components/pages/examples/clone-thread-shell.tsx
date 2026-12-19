"use client";

import {
  ThreadList,
  ThreadListItems,
  ThreadListNew,
  ThreadListRoot,
  ThreadListSearch,
} from "@/components/assistant-ui/elements/thread-list.aui";
import { TooltipIconButton } from "@/components/assistant-ui/elements/tooltip-icon-button";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { registerBackDismissHandler } from "@/lib/platform/bridge";
import { useAuiState } from "@assistant-ui/react";
import { MenuIcon, PanelLeftIcon, XIcon } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FC, type MouseEvent, type ReactNode, type TouchEvent as ReactTouchEvent } from "react";

type SidebarGesture = {
  mode: "open" | "close";
  startX: number;
  startY: number;
  startTime: number;
  startOffset: number;
  deltaX: number;
  dragging: boolean;
};

const isSidebarGestureIgnored = (target: EventTarget | null) =>
  target instanceof Element &&
  (Boolean(
    target.closest(
      "button, a, input, textarea, select, [contenteditable='true'], [role='slider'], [data-no-sidebar-swipe], [data-horizontal-scroll]",
    ),
  ) || Boolean(window.getSelection()?.toString()));

const getSidebarGestureNodes = () => ({
  popup: document.querySelector<HTMLElement>(
    '[data-slot="sheet-content"][data-side="left"]',
  ),
  overlay: document.querySelector<HTMLElement>('[data-slot="sheet-overlay"]'),
});

type CloneThreadShellProps = {
  children: ReactNode;
  railClassName?: string | undefined;
  collapsed?: boolean | undefined;
  onCollapsedChange?: ((value: boolean) => void) | undefined;
  mobileSidebarOpen?: boolean | undefined;
  onMobileSidebarOpenChange?: ((value: boolean) => void) | undefined;
  headerContent?: ReactNode | undefined;
  sidebarFooter?: ((collapsed: boolean, closeMobile: () => void) => ReactNode) | undefined;
  sheetTitle?: ReactNode | undefined;
  showSearch?: boolean | undefined;
  wrapNewThreadTooltip?: boolean | undefined;
};

export const CloneThreadShell: FC<CloneThreadShellProps> = ({
  children,
  railClassName,
  collapsed,
  onCollapsedChange,
  mobileSidebarOpen,
  onMobileSidebarOpenChange,
  headerContent,
  sidebarFooter,
  sheetTitle,
  showSearch = true,
  wrapNewThreadTooltip = false,
}) => {
  const [internalCollapsed, setInternalCollapsed] = useState(true);
  const [internalMobileOpen, setInternalMobileOpen] = useState(false);
  const [search, setSearch] = useState("");
  const sidebarGestureRef = useRef<SidebarGesture | null>(null);
  const settledGestureRef = useRef<SidebarGesture | null>(null);
  const hasThreads = useAuiState((s) => s.threads.threadIds.length > 0);

  const collapsedControlled = collapsed !== undefined;
  const mobileControlled = mobileSidebarOpen !== undefined;

  const sidebarCollapsed = collapsed ?? internalCollapsed;
  const mobileOpen = mobileSidebarOpen ?? internalMobileOpen;

  const setSidebarCollapsed = (value: boolean) => {
    if (!collapsedControlled) setInternalCollapsed(value);
    onCollapsedChange?.(value);
  };
  const setMobileOpen = useCallback(
    (open: boolean) => {
      if (!mobileControlled) setInternalMobileOpen(open);
      onMobileSidebarOpenChange?.(open);
    },
    [mobileControlled, onMobileSidebarOpenChange],
  );

  const trackSidebarGesture = (gesture: SidebarGesture, deltaX: number) => {
    const { popup, overlay } = getSidebarGestureNodes();
    if (!popup) return;

    const width = popup.offsetWidth || window.innerWidth * 0.75;
    const offset = Math.max(
      -width,
      Math.min(0, gesture.startOffset + deltaX),
    );
    const progress = Math.max(0, Math.min(1, (offset + width) / width));

    // Write only to the two surfaces being dragged; avoid React renders per touch move.
    popup.style.transition = "none";
    popup.style.willChange = "translate";
    popup.style.translate = `${offset}px 0px`;
    if (overlay) {
      overlay.style.transition = "none";
      overlay.style.opacity = String(progress);
    }
  };

  const settleSidebarGesture = (
    gesture: SidebarGesture,
    open: boolean,
  ) => {
    const { popup, overlay } = getSidebarGestureNodes();
    if (popup) {
      // Freeze at the current compositor position, then let the sheet's CSS transition
      // retarget to its open or closed state on the next frame.
      popup.style.translate = getComputedStyle(popup).translate;
      popup.style.transition = "";
    }
    if (overlay) {
      overlay.style.opacity = getComputedStyle(overlay).opacity;
      overlay.style.transition = "";
    }

    sidebarGestureRef.current = null;
    settledGestureRef.current = gesture;
    setMobileOpen(open);
    requestAnimationFrame(() => {
      if (settledGestureRef.current !== gesture || sidebarGestureRef.current) return;
      const nodes = getSidebarGestureNodes();
      if (nodes.popup) {
        nodes.popup.style.translate = "";
        nodes.popup.style.transition = "";
        nodes.popup.style.willChange = "";
      }
      if (nodes.overlay) {
        nodes.overlay.style.opacity = "";
        nodes.overlay.style.transition = "";
      }
      settledGestureRef.current = null;
    });
  };

  const beginSidebarGesture = (
    event: ReactTouchEvent<HTMLDivElement>,
    mode: SidebarGesture["mode"],
  ) => {
    if (!window.matchMedia("(max-width: 767px)").matches) return;
    const active = document.activeElement;
    if (
      mode === "open" &&
      active instanceof HTMLElement &&
      active.matches('input, textarea, select, [contenteditable="true"]')
    ) return;
    const touch = event.touches[0];
    if (!touch || isSidebarGestureIgnored(event.target)) return;
    // Leave Android's system Back edge untouched; gestures can start anywhere beyond it.
    if (mode === "open" && touch.clientX < 44) return;

    settledGestureRef.current = null;
    const { popup } = getSidebarGestureNodes();
    const width = popup?.offsetWidth || window.innerWidth * 0.75;
    const computedOffset = popup
      ? Number.parseFloat(getComputedStyle(popup).translate)
      : Number.NaN;
    const startOffset = Number.isFinite(computedOffset)
      ? computedOffset
      : mode === "open"
        ? -width
        : 0;

    sidebarGestureRef.current = {
      mode,
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: performance.now(),
      startOffset,
      deltaX: 0,
      dragging: false,
    };
  };

  const moveSidebarGesture = (event: ReactTouchEvent<HTMLDivElement>) => {
    const gesture = sidebarGestureRef.current;
    const touch = event.touches[0];
    if (!gesture || !touch) return;

    const deltaX = touch.clientX - gesture.startX;
    const deltaY = Math.abs(touch.clientY - gesture.startY);
    if (!gesture.dragging) {
      if (Math.abs(deltaX) < 8 && deltaY < 8) return;
      if (deltaY > Math.abs(deltaX) * 1.25) {
        sidebarGestureRef.current = null;
        return;
      }
      if ((gesture.mode === "open" && deltaX <= 0) || (gesture.mode === "close" && deltaX >= 0)) {
        sidebarGestureRef.current = null;
        return;
      }
      gesture.dragging = true;
      if (gesture.mode === "open") setMobileOpen(true);
    }

    gesture.deltaX = deltaX;
    trackSidebarGesture(gesture, deltaX);
  };

  const endSidebarGesture = (cancelled = false) => {
    const gesture = sidebarGestureRef.current;
    if (!gesture) return;
    if (!gesture.dragging) {
      sidebarGestureRef.current = null;
      return;
    }

    const elapsed = Math.max(1, performance.now() - gesture.startTime);
    const velocity = gesture.deltaX / elapsed;
    const { popup } = getSidebarGestureNodes();
    const width = popup?.offsetWidth || window.innerWidth * 0.75;
    const moved = Math.abs(gesture.deltaX);
    const enough = !cancelled && moved > 24 &&
      (moved >= width * 0.4 || Math.abs(velocity) >= 0.5);
    const open = cancelled
      ? gesture.mode === "close"
      : gesture.mode === "open"
        ? enough
        : !enough;
    settleSidebarGesture(gesture, open);
  };

  useLayoutEffect(() => {
    const gesture = sidebarGestureRef.current;
    if (mobileOpen && gesture?.mode === "open" && gesture.dragging) {
      trackSidebarGesture(gesture, gesture.deltaX);
    }
  }, [mobileOpen]);

  useEffect(() => {
    if (!mobileOpen) return;
    return registerBackDismissHandler(() => {
      setMobileOpen(false);
      return true;
    });
  }, [mobileOpen, setMobileOpen]);

  const closeMobileSidebarAfterNavigation = (
    event: MouseEvent<HTMLDivElement>,
  ) => {
    if (!(event.target instanceof Element)) return;
    if (
      event.target.closest(
        '[data-slot="aui_thread-list-item-trigger"], [data-slot="aui_thread-list-new"]',
      )
    ) {
      setMobileOpen(false);
    }
  };

  const newThread = (
    <ThreadListNew
      className={cn(
        "overflow-hidden transition-[width,gap,padding] duration-200 ease-out",
        sidebarCollapsed
          ? "w-8 gap-0 px-2 has-[>svg]:px-2"
          : "w-full gap-2 px-2.5 has-[>svg]:px-2.5",
      )}
      labelClassName={cn(
        "overflow-hidden transition-[max-width,opacity] duration-200 ease-out",
        sidebarCollapsed ? "max-w-0 opacity-0" : "max-w-24 opacity-100",
      )}
    />
  );

  return (
    <div
      className="relative flex h-full w-full overflow-hidden"
      onTouchStart={(event) => beginSidebarGesture(event, "open")}
      onTouchMove={moveSidebarGesture}
      onTouchEnd={() => endSidebarGesture()}
      onTouchCancel={() => endSidebarGesture(true)}
    >
      <aside
        className={cn(
          "ci-glass-rail bg-muted/30 hidden h-full shrink-0 flex-col overflow-hidden border-r transition-[width] duration-200 md:flex",
          railClassName,
          sidebarCollapsed ? "w-12" : "w-[18rem]",
        )}
      >
        <div className="flex min-h-12 shrink-0 items-center overflow-hidden px-2 pt-[var(--ci-safe-top)]">
          {!collapsedControlled && (
            <TooltipIconButton
              variant="ghost"
              size="icon"
              tooltip={sidebarCollapsed ? "Show sidebar" : "Hide sidebar"}
              side="right"
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              className="size-8"
            >
              <PanelLeftIcon className="size-4" />
            </TooltipIconButton>
          )}
          {headerContent !== undefined
            ? headerContent
            : !sidebarCollapsed && (
              <span className="ml-2 truncate text-sm font-medium">Chats</span>
            )}
        </div>

        <ThreadListRoot
          className={cn(
            "relative flex-1 transition-[padding,width] duration-200",
            sidebarCollapsed
              ? "w-12 overflow-hidden px-2 pt-1"
              : "w-[18rem] overflow-y-auto p-3",
          )}
        >
          {wrapNewThreadTooltip ? (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger render={newThread} />
                {sidebarCollapsed && (
                  <TooltipContent side="right">New Thread</TooltipContent>
                )}
              </Tooltip>
            </TooltipProvider>
          ) : (
            newThread
          )}
          {showSearch && hasThreads && (
            <div
              aria-hidden={sidebarCollapsed}
              inert={sidebarCollapsed}
              className={cn(
                "transition-opacity duration-150",
                sidebarCollapsed && "pointer-events-none opacity-0",
              )}
            >
              <ThreadListSearch value={search} onValueChange={setSearch} />
            </div>
          )}
          <ThreadListItems
            searchQuery={showSearch && hasThreads ? search : ""}
            aria-hidden={sidebarCollapsed}
            inert={sidebarCollapsed}
            className={cn(
              "transition-[opacity,transform] duration-150",
              sidebarCollapsed
                ? "pointer-events-none opacity-0"
                : "translate-x-0 opacity-100",
            )}
          />
        </ThreadListRoot>

        {sidebarFooter && (
          <div className="mt-auto shrink-0 border-t border-inherit p-2 pb-[calc(0.5rem+var(--ci-safe-bottom))]">
            {sidebarFooter(sidebarCollapsed, () => setMobileOpen(false))}
          </div>
        )}
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        {!mobileControlled && (
          <div className="absolute top-[calc(0.5rem+var(--ci-safe-top))] left-2 z-20 md:hidden">
            <SheetTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
          className="bg-background/70 size-11"
                >
                  <MenuIcon className="size-4" />
                  <span className="sr-only">Open chat history</span>
                </Button>
              }
            />
          </div>
        )}
        <SheetContent
          side="left"
          showCloseButton={false}
          className="ci-glass-rail flex flex-col p-0 pt-[var(--ci-safe-top)] pb-[var(--ci-safe-bottom)] data-[side=left]:w-[84vw] data-[side=left]:sm:max-w-md"
          onTouchStart={(event) => {
            // A gesture that starts on the drawer belongs to the drawer. Letting this
            // bubble to the chat surface reclassifies a close swipe as an open swipe.
            event.stopPropagation();
            beginSidebarGesture(event, "close");
          }}
          onTouchMove={moveSidebarGesture}
          onTouchEnd={() => endSidebarGesture()}
          onTouchCancel={() => endSidebarGesture(true)}
        >
          <div className="flex h-12 shrink-0 items-center justify-between gap-3 px-4">
            <SheetTitle className="min-w-0 truncate text-sm font-medium">
              {sheetTitle ?? "Chats"}
            </SheetTitle>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Close chat history"
              onClick={(event) => {
                event.stopPropagation();
                setMobileOpen(false);
              }}
            >
              <XIcon className="size-4" />
            </Button>
          </div>
          <div
            className="relative flex-1 overflow-y-auto p-4"
            onClick={closeMobileSidebarAfterNavigation}
          >
            <ThreadList />
          </div>
          {sidebarFooter && (
            <div className="mt-auto shrink-0 border-t px-4 py-3">
              {sidebarFooter(false, () => setMobileOpen(false))}
            </div>
          )}
        </SheetContent>
      </Sheet>

      <div className="min-w-0 flex-1 overflow-hidden">{children}</div>
    </div>
  );
};

