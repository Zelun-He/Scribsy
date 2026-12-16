"use client";

import { useEffect, useState, useRef, Suspense } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  LayoutDashboard,
  ClipboardList,
  Users,
  CalendarDays,
  FileText,
  Settings,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { Wordmark } from "@/components/wordmark";
import { useAuth } from "@/lib/auth";
import { apiClient } from "@/lib/api";
import { needsReview } from "@/lib/dashboard";
import { NewNoteLink } from "@/components/ui/new-note-link";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import styles from "./app-sidebar.module.css";

const navigation = [
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { name: "Review queue", href: "/notes?filter=review", icon: ClipboardList },
  { name: "Patients", href: "/patients", icon: Users },
  { name: "Schedule", href: "/schedule", icon: CalendarDays },
  { name: "Notes history", href: "/notes", icon: FileText },
  { name: "Settings", href: "/settings", icon: Settings },
];

export function AppSidebar({ preview = false }: { preview?: boolean }) {
  return (
    <Suspense fallback={null}>
      <WorkspaceNavigation preview={preview} />
    </Suspense>
  );
}

function WorkspaceNavigation({ preview }: { preview: boolean }) {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const params = useSearchParams();
  const reviewActive =
    (pathname === "/notes" || /^\/notes\/\d+/.test(pathname)) &&
    params.get("filter") === "review";
  const menuButton = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLElement>(null);
  useEffect(() => {
    setOpen(false);
  }, [pathname, params]);

  useEffect(() => {
    if (!open) return;
    const opener = menuButton.current;
    const mobile = window.matchMedia("(max-width: 760px)");
    const close = () => setOpen(false);
    const main = document.querySelector<HTMLElement>(".workspace-main");
    if (main) main.inert = true;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      if (event.key !== "Tab") return;
      const links = menu.current?.querySelectorAll<HTMLElement>(
        "a, button:not(:disabled)",
      );
      if (!links?.length) return;
      const first = links[0],
        last = links[links.length - 1];
      if (document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    menu.current?.querySelector("a")?.focus();
    mobile.addEventListener("change", close);
    document.addEventListener("keydown", onKey);
    return () => {
      if (main) main.inert = false;
      document.removeEventListener("keydown", onKey);
      mobile.removeEventListener("change", close);
      opener?.focus({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    let current = true;
    if (user && pathname !== "/dashboard") {
      apiClient
        .getDashboard()
        .then((data) => {
          if (current) setCount(data.notes.filter(needsReview).length);
        })
        .catch(() => {});
    }
    return () => {
      current = false;
    };
  }, [pathname, user]);
  useEffect(() => {
    const onCount = (event: Event) =>
      setCount((event as CustomEvent<number>).detail);
    window.addEventListener("scribsy:review-count", onCount);
    return () => window.removeEventListener("scribsy:review-count", onCount);
  }, []);
  const destination = (href: string) => (preview ? "/login" : href);
  return (
    <>
      <div className={styles.mobileBar}>
        <Link href="/dashboard" className={styles.brand}>
          <Wordmark />
        </Link>
        <div className={styles.mobileActions}>
          <ThemeToggle compact />
          <button
            ref={menuButton}
            aria-label={open ? "Close navigation" : "Open navigation"}
            aria-expanded={open}
            aria-controls="workspace-navigation"
            onClick={() => setOpen((previous) => !previous)}
          >
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>
      {open && (
        <button
          className={styles.backdrop}
          tabIndex={-1}
          aria-label="Close navigation"
          onClick={() => setOpen(false)}
        />
      )}
      <aside
        ref={menu}
        id="workspace-navigation"
        className={`${styles.sidebar} ${open ? styles.open : ""}`}
        aria-label="Workspace navigation"
      >
        <div className={styles.brandRow}>
          <Link
            href="/dashboard"
            className={styles.brand}
            onClick={() => setOpen(false)}
          >
            <Wordmark />
          </Link>
          {open && (
            <button aria-label="Close menu" onClick={() => setOpen(false)}>
              <X size={20} />
            </button>
          )}
        </div>
        <NewNoteLink
          className={styles.newNote}
          href={
            user?.is_demo
              ? "/sample-visit"
              : destination("/notes/new?mode=record")
          }
          onClick={() => setOpen(false)}
          title={
            !preview && !user?.is_demo
              ? "Start recording a new visit"
              : undefined
          }
          label={user?.is_demo ? "Try sample visit" : "New note"}
          aria-current={pathname === "/notes/new" ? "page" : undefined}
        />
        <nav>
          {navigation
            .filter((item) => !(user?.is_demo && item.href === "/settings"))
            .map((item) => {
              const active =
                item.name === "Review queue"
                  ? reviewActive
                  : item.href === "/notes"
                    ? (pathname === "/notes" ||
                        /^\/notes\/\d+/.test(pathname)) &&
                      !reviewActive
                    : pathname === item.href ||
                      (item.href === "/schedule" &&
                        pathname.startsWith("/appointments/")) ||
                      (item.href === "/patients" &&
                        pathname.startsWith("/patients/"));
              return (
                <Link
                  key={item.name}
                  className={active ? styles.active : ""}
                  href={
                    preview && item.href !== "/dashboard" ? "/login" : item.href
                  }
                  aria-current={active ? "page" : undefined}
                  onClick={() => {
                    setOpen(false);
                  }}
                >
                  <item.icon size={17} />
                  <span>{item.name}</span>
                  {item.name === "Review queue" && (preview || count > 0) && (
                    <b>{preview ? 3 : count}</b>
                  )}
                </Link>
              );
            })}
        </nav>
        <div className={styles.themeControls}>
          <ThemeToggle />
        </div>
        <div className={styles.account}>
          <span className={styles.avatar}>
            {preview ? "T" : user?.username.charAt(0).toUpperCase()}
          </span>
          <div>
            <strong>{preview ? "Dr. Taylor" : user?.username}</strong>
            <small>
              {preview || user?.is_demo
                ? "Sample workspace"
                : "Clinical workspace"}
            </small>
          </div>
          <button
            aria-label={preview ? "Sign in" : "Log out"}
            onClick={() => (preview ? router.push("/login") : logout())}
          >
            <LogOut size={18} />
          </button>
        </div>
      </aside>
    </>
  );
}
