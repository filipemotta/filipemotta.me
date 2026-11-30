import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useLanguage } from "../i18n/LanguageContext";
import LanguageSwitcher from "./LanguageSwitcher";
import posts from "../data/posts";
import tools from "../data/tools";

// Bare /tools shows the first tool, so it counts as that tool being active.
const isToolActive = (tool, pathname) => pathname === tool.path || (pathname === "/tools" && tool.id === tools[0]?.id);

function Chevron({ open }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 12 12"
      className={`h-3 w-3 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <path d="M3 4.5 6 7.5 9 4.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Desktop "Tools" dropdown: menu-button pattern with full keyboard support. */
function ToolsDropdown({ pathname, label }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);
  const buttonRef = useRef(null);
  const itemRefs = useRef([]);
  const onTools = pathname === "/tools" || pathname.startsWith("/tools/");

  const focusItem = (index) => {
    const count = tools.length;
    if (!count) return;
    itemRefs.current[((index % count) + count) % count]?.focus();
  };

  const openAndFocus = (index) => {
    setOpen(true);
    // Wait for the menu to render before moving focus into it.
    requestAnimationFrame(() => focusItem(index));
  };

  // Close on route change.
  useEffect(() => setOpen(false), [pathname]);

  // Close on outside click/tap.
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e) => {
      if (!wrapperRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
    };
  }, [open]);

  const onButtonKeyDown = (e) => {
    if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
      e.preventDefault();
      openAndFocus(0);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      openAndFocus(tools.length - 1);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(false);
    }
  };

  const onMenuKeyDown = (e) => {
    const current = itemRefs.current.indexOf(document.activeElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      focusItem(current + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      focusItem(current - 1);
    } else if (e.key === "Home") {
      e.preventDefault();
      focusItem(0);
    } else if (e.key === "End") {
      e.preventDefault();
      focusItem(tools.length - 1);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    } else if (e.key === "Tab") {
      // Let focus move on naturally; just close the menu.
      setOpen(false);
    }
  };

  // Tab (or any focus move) out of the dropdown closes it.
  const onBlur = (e) => {
    if (!wrapperRef.current?.contains(e.relatedTarget)) setOpen(false);
  };

  return (
    <div ref={wrapperRef} className="relative" onBlur={onBlur}>
      <button
        ref={buttonRef}
        type="button"
        id="nav-tools-button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls="nav-tools-menu"
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onButtonKeyDown}
        className={`flex cursor-pointer items-center gap-1.5 rounded-md border-none bg-transparent px-3 py-2 text-sm transition-colors hover:text-white ${
          onTools || open ? "text-white" : "text-muted"
        }`}
      >
        {label}
        <Chevron open={open} />
      </button>

      <ul
        id="nav-tools-menu"
        role="menu"
        aria-labelledby="nav-tools-button"
        hidden={!open}
        onKeyDown={onMenuKeyDown}
        className="absolute right-0 top-full mt-2 min-w-[240px] list-none rounded-xl p-1.5"
        style={{
          background: "rgba(10, 13, 19, 0.96)",
          backdropFilter: "blur(18px)",
          WebkitBackdropFilter: "blur(18px)",
          boxShadow: "inset 0 0 0 1px var(--hairline-strong), 0 16px 40px -16px rgba(0, 0, 0, 0.8)",
        }}
      >
        {tools.map((tool, i) => {
          const active = isToolActive(tool, pathname);
          return (
            <li key={tool.id} role="none">
              <Link
                ref={(el) => {
                  itemRefs.current[i] = el;
                }}
                role="menuitem"
                tabIndex={-1}
                to={tool.path}
                aria-current={active ? "page" : undefined}
                onClick={() => setOpen(false)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm outline-none transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:bg-white/[0.08] focus-visible:text-white ${
                  active ? "bg-accent/10 text-white" : "text-muted"
                }`}
              >
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${active ? "bg-signal" : "bg-white/30"}`} aria-hidden="true" />
                {t(`tools.${tool.key}.menu`)}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function Nav({ active }) {
  const { t } = useLanguage();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const onHome = pathname === "/";
  const onTools = pathname === "/tools" || pathname.startsWith("/tools/");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(onTools);
  const mobileButtonRef = useRef(null);
  // Hide the Posts link when there are no posts (the section is hidden too).
  const links = t("nav.links").filter((link) => link.id !== "posts" || posts.length > 0);

  // Close the mobile menu on route change.
  useEffect(() => setMobileOpen(false), [pathname]);

  // Esc closes the mobile menu and returns focus to its toggle.
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setMobileOpen(false);
        mobileButtonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  // On home, scroll to the section; elsewhere, go home and let Home scroll to #id.
  const goTo = (id) => {
    setMobileOpen(false);
    if (onHome) {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      navigate(`/#${id}`);
    }
  };

  return (
    <nav className="glass-nav fixed top-0 z-50 w-full">
      <div className="container-site flex h-16 items-center justify-between gap-4">
        <button
          onClick={() => goTo("hero")}
          className="cursor-pointer border-none bg-transparent font-display text-lg font-bold tracking-tight text-white"
        >
          filipemotta<span className="text-accent">.me</span>
        </button>

        <div className="flex items-center gap-1 sm:gap-2">
          <div className="mr-2 hidden items-center lg:flex">
            {links.map((link) => (
              <button
                key={link.id}
                onClick={() => goTo(link.id)}
                aria-current={active === link.id ? "true" : undefined}
                className={`cursor-pointer rounded-md border-none bg-transparent px-3 py-2 text-sm transition-colors hover:text-white ${
                  active === link.id ? "text-white" : "text-muted"
                }`}
              >
                {link.label}
              </button>
            ))}
            {tools.length > 0 && <ToolsDropdown pathname={pathname} label={t("nav.tools")} />}
          </div>
          <LanguageSwitcher />
          <button
            onClick={() => goTo("contact")}
            className="btn-primary ml-2 hidden cursor-pointer border-none !px-4 !py-2 !text-sm sm:inline-flex"
          >
            {t("nav.contact")}
          </button>
          <button
            ref={mobileButtonRef}
            type="button"
            aria-expanded={mobileOpen}
            aria-controls="nav-mobile-menu"
            aria-label={mobileOpen ? t("nav.closeMenu") : t("nav.openMenu")}
            onClick={() => setMobileOpen((v) => !v)}
            className="ml-1 flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border-none bg-transparent text-muted transition-colors hover:text-white lg:hidden"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              {mobileOpen ? <path d="M5 5l10 10M15 5L5 15" /> : <path d="M3 6h14M3 10h14M3 14h14" />}
            </svg>
          </button>
        </div>
      </div>

      <div id="nav-mobile-menu" hidden={!mobileOpen} className="border-t lg:hidden" style={{ borderColor: "var(--hairline)" }}>
        <div className="container-site flex max-h-[calc(100vh-4rem)] flex-col gap-0.5 overflow-y-auto py-3">
          {links.map((link) => (
            <button
              key={link.id}
              onClick={() => goTo(link.id)}
              aria-current={active === link.id ? "true" : undefined}
              className={`cursor-pointer rounded-md border-none bg-transparent px-3 py-2.5 text-left text-[15px] transition-colors hover:text-white ${
                active === link.id ? "text-white" : "text-muted"
              }`}
            >
              {link.label}
            </button>
          ))}

          {tools.length > 0 && (
            <>
              <button
                type="button"
                aria-expanded={mobileToolsOpen}
                aria-controls="nav-mobile-tools"
                onClick={() => setMobileToolsOpen((v) => !v)}
                className={`flex cursor-pointer items-center justify-between rounded-md border-none bg-transparent px-3 py-2.5 text-left text-[15px] transition-colors hover:text-white ${
                  onTools ? "text-white" : "text-muted"
                }`}
              >
                {t("nav.tools")}
                <Chevron open={mobileToolsOpen} />
              </button>
              <ul id="nav-mobile-tools" hidden={!mobileToolsOpen} className="mb-1 ml-3 list-none border-l pl-2" style={{ borderColor: "var(--hairline-strong)" }}>
                {tools.map((tool) => {
                  const toolActive = isToolActive(tool, pathname);
                  return (
                    <li key={tool.id}>
                      <Link
                        to={tool.path}
                        aria-current={toolActive ? "page" : undefined}
                        onClick={() => setMobileOpen(false)}
                        className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors hover:text-white ${
                          toolActive ? "bg-accent/10 text-white" : "text-muted"
                        }`}
                      >
                        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${toolActive ? "bg-signal" : "bg-white/30"}`} aria-hidden="true" />
                        {t(`tools.${tool.key}.menu`)}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          <button onClick={() => goTo("contact")} className="btn-primary mt-2 cursor-pointer border-none !py-2.5 !text-sm sm:hidden">
            {t("nav.contact")}
          </button>
        </div>
      </div>
    </nav>
  );
}
