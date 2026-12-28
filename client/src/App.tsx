import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PdfViewer } from "@hatch/space-sdk/pdf";
import { bytesToBase64 } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import { TerminalApp, type TerminalOpenIntent } from "./TerminalApp";
import { EditorApp } from "./EditorApp";
import { SystemApp, TrashApp, Breakdown } from "./SystemTrash";
import { DeskApp, DESK_APPS, type DeskAppId } from "./Desks";
import { ConsensusApp, CONSENSUS_APPS, type ConsensusAppId } from "./Consensus";
import { BrowserApp } from "./BrowserApp";
import { ShowcaseApp } from "./Showcase";
import { PromptLibraryApp } from "./PromptLibrary";
import { GitHubInstallApp, InstallPanel } from "./GitHubInstall";
import { zipSync } from "fflate";

const FIELDS = actionFields<typeof Actions>();

type Bootstrap = ApiResponse<typeof api, "bootstrap">;
type Settings = Bootstrap["settings"];
type Item = ApiResponse<typeof api, "listItems">["items"][number];
type Collision = "keepBoth" | "replace" | "cancel";

interface Win {
  id: number; appId: string; title: string;
  x: number; y: number; w: number; h: number; z: number;
  state: "normal" | "minimized" | "maximized";
  fileId?: number; fileName?: string;
  appState?: { parentId?: number | null; cwd?: string; editorFileIds?: number[] };
}
interface MenuState { x: number; y: number; items: { label: string; disabled?: boolean; action: () => void }[] }
interface Clipboard { ids: number[]; names: string[]; mode: "copy" | "cut" }

const APPS = [
  { id: "files", name: "Files", singleton: false, w: 880, h: 580, minW: 340, minH: 320, opens: "Folders, Recent, and every file type" },
  { id: "terminal", name: "Terminal", singleton: false, w: 780, h: 520, minW: 340, minH: 300, opens: "Allowlisted English commands over v:/" },
  { id: "editor", name: "Editor", singleton: true, w: 900, h: 600, minW: 340, minH: 320, opens: "Text and code, Monaco with Vim" },
  { id: "preview", name: "Preview", singleton: false, w: 760, h: 580, minW: 320, minH: 300, opens: "Images, PDF, Markdown, media, ZIP contents" },
  { id: "system", name: "System", singleton: true, w: 820, h: 600, minW: 340, minH: 340, opens: "Storage meters, breakdown, honest limits" },
  { id: "trash", name: "Trash", singleton: true, w: 760, h: 540, minW: 340, minH: 320, opens: "Restore or permanently delete" },
  { id: "settings", name: "Settings", singleton: true, w: 720, h: 580, minW: 340, minH: 340, opens: "Appearance, editor, terminal, storage" },
  { id: "browser", name: "Internet Browser", singleton: true, w: 920, h: 640, minW: 340, minH: 380, opens: "Tabs, bookmarks, history; sealed frame, blocked sites open externally" },
  { id: "onething", name: "One Thing", singleton: true, w: 560, h: 560, minW: 320, minH: 360, opens: "One imminent thing, focus timer" },
  { id: "housing", name: "Housing War Room", singleton: true, w: 720, h: 620, minW: 340, minH: 360, opens: "Housing options — dated and labelled" },
  { id: "nightshift", name: "Night Shift", singleton: true, w: 640, h: 600, minW: 340, minH: 360, opens: "Shift clock, bus leave-by, pay estimate" },
  { id: "transpower", name: "TransPower Desk", singleton: true, w: 640, h: 580, minW: 340, minH: 340, opens: "Scheduled queue and draft notes" },
  { id: "ghostfox", name: "Ghost Fox Vault", singleton: true, w: 680, h: 620, minW: 340, minH: 360, opens: "Book, TERMINAL, Sanctuary, Who Kept This" },
  { id: "money", name: "Money Glance", singleton: true, w: 620, h: 560, minW: 340, minH: 340, opens: "Due dates only — no fake balances" },
  { id: "ghostvoice", name: "Ghost Voice", singleton: true, w: 620, h: 600, minW: 340, minH: 360, opens: "Browser speech with captions" },
  { id: "purpleroom", name: "Purple Room", singleton: true, w: 640, h: 600, minW: 340, minH: 360, opens: "Creative prompts and writing" },
  { id: "tonight", name: "Tonight", singleton: true, w: 600, h: 620, minW: 320, minH: 380, opens: "One next action, source and date" },
  { id: "cortex", name: "Ghost Cortex", singleton: true, w: 680, h: 620, minW: 340, minH: 380, opens: "Search files and desks with citations" },
  { id: "recovery", name: "Ghost Recovery", singleton: true, w: 700, h: 640, minW: 340, minH: 380, opens: "Checksum export, ZIP verify, version history" },
  { id: "trust", name: "Trust & Labels", singleton: true, w: 700, h: 640, minW: 340, minH: 380, opens: "Data labels, action gate, activity log" },
  { id: "realms", name: "Ghost Realms", singleton: true, w: 680, h: 620, minW: 340, minH: 380, opens: "Contextual workspaces" },
  { id: "relay", name: "Ghost Relay", singleton: true, w: 680, h: 640, minW: 340, minH: 380, opens: "Dry-run workflows with approval gates" },
  { id: "irn", name: "IRN Browser", singleton: true, w: 680, h: 640, minW: 340, minH: 380, opens: "Read-only IRN status cards and verified links" },
  { id: "showcase", name: "Showcase Screenshots", singleton: true, w: 860, h: 680, minW: 340, minH: 420, opens: "Sanitized demo scenes, PNG export for Reddit/GitHub" },
  { id: "prompts", name: "Prompt Library", singleton: true, w: 900, h: 660, minW: 340, minH: 420, opens: "Searchable prompts with {{variables}}, favorites, copy, import/export — never auto-sent" },
  { id: "github", name: "GitHub Install Tree", singleton: true, w: 860, h: 680, minW: 340, minH: 420, opens: "Sanitized downloadable source for GitHub, push/clone commands, phone & Mac install" },
] as const;
type AppId = (typeof APPS)[number]["id"];
const appById = (id: string) => APPS.find((a) => a.id === id) ?? APPS[0];

const WALLPAPERS: Record<string, { label: string; css: string }> = {
  "ember-fox": { label: "Ember Fox", css: "radial-gradient(ellipse 90% 60% at 75% 110%, rgba(234,88,12,.75), transparent 60%), radial-gradient(ellipse 70% 55% at 15% -10%, rgba(124,58,237,.85), transparent 65%), linear-gradient(160deg, #2a0f45 0%, #4c1d95 45%, #7c2d12 100%)" },
  "plum-dusk": { label: "Plum Dusk", css: "radial-gradient(ellipse 80% 60% at 50% 115%, rgba(245,158,11,.55), transparent 60%), linear-gradient(175deg, #1c0b33 0%, #581c87 55%, #831843 100%)" },
  "amber-honey": { label: "Amber Honey", css: "radial-gradient(ellipse 75% 60% at 20% 0%, rgba(251,191,36,.8), transparent 60%), linear-gradient(150deg, #451a03 0%, #92400e 50%, #4c1d95 110%)" },
  "midnight-garden": { label: "Midnight Garden", css: "radial-gradient(ellipse 70% 55% at 85% 10%, rgba(217,70,239,.45), transparent 60%), linear-gradient(165deg, #0f0524 0%, #312e81 55%, #134e4a 115%)" },
};
const ACCENTS = ["#7C3AED", "#6D28D9", "#B45309", "#EA580C", "#DB2777", "#0F766E", "#006BFF"];

export function fmtBytes(n: number): string {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GiB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} MiB`;
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KiB`;
  return `${n} B`;
}
const extOf = (name: string) => { const i = name.lastIndexOf("."); return i > 0 ? name.slice(i + 1).toLowerCase() : ""; };
function kindLabel(item: Item): string {
  if (item.kind === "folder") return "Folder";
  const ext = extOf(item.name);
  return ext ? `${ext.toUpperCase()} file` : "File";
}

function FoxMark({ size = 120, opacity = 0.9 }: { size?: number; opacity?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" style={{ opacity, filter: "drop-shadow(0 6px 18px rgba(0,0,0,.45))" }}>
      <path d="M18 8 L42 30 L58 30 L82 8 L76 44 Q74 66 50 92 Q26 66 24 44 Z" fill="#f59e0b" />
      <path d="M24 44 Q26 66 50 92 Q74 66 76 44 Q63 56 50 56 Q37 56 24 44 Z" fill="#fff7ea" />
      <path d="M18 8 L42 30 L34 44 L24 40 Z" fill="#7c2d12" />
      <path d="M82 8 L58 30 L66 44 L76 40 Z" fill="#7c2d12" />
      <circle cx="38" cy="48" r="3.4" fill="#2a1545" />
      <circle cx="62" cy="48" r="3.4" fill="#2a1545" />
      <path d="M45 78 Q50 82 55 78 L50 88 Z" fill="#2a1545" />
    </svg>
  );
}
function AppIcon({ appId, size = 44 }: { appId: string; size?: number }) {
  const s = { width: size, height: size, filter: "drop-shadow(0 4px 10px rgba(10,0,25,.45))" } as const;
  if (appId === "files") return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <path d="M6 16 Q6 10 12 10 L26 10 L32 18 L52 18 Q58 18 58 24 L58 48 Q58 54 52 54 L12 54 Q6 54 6 48 Z" fill="#f59e0b" />
      <path d="M6 26 L58 26 L54 52 Q53 56 48 56 L14 56 Q9 56 8 52 Z" fill="#fbbf24" />
      <path d="M6 26 L58 26 L57 32 L7 32 Z" fill="#d97706" opacity=".55" />
    </svg>);
  if (appId === "preview") return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <path d="M4 32 Q20 12 32 12 Q44 12 60 32 Q44 52 32 52 Q20 52 4 32 Z" fill="#f6effc" />
      <circle cx="32" cy="32" r="12" fill="#7c3aed" />
      <circle cx="32" cy="32" r="5.5" fill="#2a1545" />
      <circle cx="36" cy="27" r="2.4" fill="#fff7ea" />
    </svg>);
  if (appId === "terminal") return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <rect x="5" y="10" width="54" height="44" rx="7" fill="#211227" stroke="#f59e0b" strokeWidth="2.5" />
      <path d="M14 24 L26 32 L14 40" fill="none" stroke="#fbbf24" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="30" y="39" width="18" height="4.5" rx="2" fill="#fff7ea" />
    </svg>);
  if (appId === "editor") return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <path d="M14 4 L42 4 L54 16 L54 56 Q54 60 50 60 L14 60 Q10 60 10 56 L10 8 Q10 4 14 4 Z" fill="#fffaf2" stroke="#7c3aed" strokeWidth="2.5" />
      <path d="M42 4 L42 16 L54 16" fill="none" stroke="#7c3aed" strokeWidth="2.5" />
      <path d="M18 28 L46 28 M18 38 L46 38 M18 48 L36 48" stroke="#a78bfa" strokeWidth="4" strokeLinecap="round" />
      <circle cx="46" cy="48" r="4" fill="#f59e0b" />
    </svg>);
  if (appId === "system") return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <rect x="8" y="34" width="10" height="20" rx="3" fill="#7c3aed" />
      <rect x="24" y="22" width="10" height="32" rx="3" fill="#f59e0b" />
      <rect x="40" y="10" width="10" height="44" rx="3" fill="#db2777" />
      <path d="M6 56 L58 56" stroke="#f6effc" strokeWidth="3" strokeLinecap="round" />
    </svg>);
  if (appId === "trash") return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <path d="M14 18 L50 18 L46 56 Q45 60 41 60 L23 60 Q19 60 18 56 Z" fill="#a78bfa" />
      <rect x="10" y="12" width="44" height="7" rx="3.5" fill="#7c3aed" />
      <rect x="26" y="5" width="12" height="7" rx="3.5" fill="#f59e0b" />
      <path d="M25 28 L27 50 M39 28 L37 50" stroke="#2a1545" strokeWidth="3.5" strokeLinecap="round" />
    </svg>);
  if (appId === "onething") return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <circle cx="32" cy="32" r="24" fill="none" stroke="#f59e0b" strokeWidth="5" />
      <circle cx="32" cy="32" r="13" fill="none" stroke="#db2777" strokeWidth="5" />
      <circle cx="32" cy="32" r="4.5" fill="#fff7ea" />
    </svg>);
  if (appId === "housing") return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <path d="M8 30 L32 8 L56 30 L50 30 L50 56 L38 56 L38 40 L26 40 L26 56 L14 56 L14 30 Z" fill="#f59e0b" />
      <circle cx="32" cy="27" r="4" fill="#2a1545" />
    </svg>);
  if (appId === "nightshift") return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <path d="M44 6 A26 26 0 1 0 58 44 A21 21 0 0 1 44 6 Z" fill="#fbbf24" />
      <circle cx="46" cy="14" r="3" fill="#fff7ea" /><circle cx="54" cy="26" r="2.2" fill="#fff7ea" />
    </svg>);
  if (appId === "transpower") return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <path d="M32 56 Q10 40 10 22 Q10 8 23 8 Q30 8 32 15 Q34 8 41 8 Q54 8 54 22 Q54 40 32 56 Z" fill="#db2777" />
      <path d="M20 28 L44 28 M32 18 L32 40" stroke="#fff7ea" strokeWidth="4" strokeLinecap="round" />
    </svg>);
  if (appId === "ghostfox") return <FoxMark size={size} />;
  if (appId === "money") return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <circle cx="32" cy="32" r="25" fill="#f59e0b" stroke="#b45309" strokeWidth="3" />
      <text x="32" y="43" textAnchor="middle" fontSize="30" fontWeight="800" fill="#451a03">$</text>
    </svg>);
  if (appId === "ghostvoice") return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <path d="M14 26 L26 26 L44 12 L44 52 L26 38 L14 38 Z" fill="#a78bfa" />
      <path d="M50 22 Q56 32 50 42" fill="none" stroke="#f59e0b" strokeWidth="4" strokeLinecap="round" />
    </svg>);
  if (appId === "purpleroom") return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <rect x="10" y="8" width="44" height="48" rx="6" fill="#581c87" />
      <path d="M32 18 L38 30 L32 44 L26 30 Z" fill="#fbbf24" />
      <circle cx="32" cy="30" r="3.5" fill="#fff7ea" />
    </svg>);
  if (appId === "tonight") return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <circle cx="32" cy="34" r="22" fill="#2a1545" stroke="#f59e0b" strokeWidth="3" />
      <path d="M32 22 L32 34 L42 40" fill="none" stroke="#fbbf24" strokeWidth="4" strokeLinecap="round" />
      <path d="M20 8 L44 8" stroke="#f6effc" strokeWidth="4" strokeLinecap="round" />
    </svg>);
  if (appId === "cortex") return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <circle cx="27" cy="27" r="16" fill="none" stroke="#a78bfa" strokeWidth="5" />
      <path d="M39 39 L54 54" stroke="#f59e0b" strokeWidth="6" strokeLinecap="round" />
      <circle cx="27" cy="27" r="4" fill="#fbbf24" />
    </svg>);
  if (appId === "recovery") return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <path d="M32 6 L54 14 L54 32 Q54 50 32 58 Q10 50 10 32 L10 14 Z" fill="#0f766e" />
      <path d="M22 32 L29 40 L44 23" fill="none" stroke="#fff7ea" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>);
  if (appId === "trust") return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <rect x="12" y="26" width="40" height="30" rx="6" fill="#7c3aed" />
      <path d="M22 26 L22 18 Q22 8 32 8 Q42 8 42 18 L42 26" fill="none" stroke="#f59e0b" strokeWidth="5" />
      <circle cx="32" cy="40" r="5" fill="#fff7ea" />
    </svg>);
  if (appId === "realms") return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <rect x="8" y="8" width="22" height="22" rx="5" fill="#7c3aed" />
      <rect x="34" y="8" width="22" height="22" rx="5" fill="#f59e0b" />
      <rect x="8" y="34" width="22" height="22" rx="5" fill="#db2777" />
      <rect x="34" y="34" width="22" height="22" rx="5" fill="#0f766e" />
    </svg>);
  if (appId === "browser") return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <rect x="5" y="8" width="54" height="48" rx="8" fill="#2a1545" stroke="#a78bfa" strokeWidth="2.5" />
      <path d="M5 20 L59 20" stroke="#a78bfa" strokeWidth="2.5" />
      <circle cx="12" cy="14" r="2.6" fill="#db2777" />
      <circle cx="20" cy="14" r="2.6" fill="#f59e0b" />
      <circle cx="28" cy="14" r="2.6" fill="#0f766e" />
      <circle cx="32" cy="38" r="12" fill="none" stroke="#fbbf24" strokeWidth="3.5" />
      <path d="M20 38 L44 38 M32 26 Q39 38 32 50 Q25 38 32 26" fill="none" stroke="#fbbf24" strokeWidth="2.8" />
    </svg>);
  if (appId === "irn") return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <circle cx="32" cy="32" r="24" fill="none" stroke="#a78bfa" strokeWidth="4" />
      <path d="M8 32 L56 32 M32 8 Q44 32 32 56 Q20 32 32 8" fill="none" stroke="#f59e0b" strokeWidth="3.5" />
    </svg>);
  if (appId === "showcase") return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <rect x="5" y="14" width="54" height="40" rx="8" fill="#2a1545" stroke="#f59e0b" strokeWidth="2.5" />
      <rect x="22" y="7" width="20" height="10" rx="4" fill="#7c3aed" />
      <circle cx="32" cy="34" r="11" fill="none" stroke="#fbbf24" strokeWidth="4" />
      <circle cx="32" cy="34" r="5" fill="#db2777" />
      <circle cx="51" cy="22" r="3" fill="#fff7ea" />
    </svg>);
  if (appId === "prompts") return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <path d="M14 6 L44 6 Q50 6 50 12 L50 58 L32 48 L14 58 Z" fill="#581c87" stroke="#f59e0b" strokeWidth="2.5" />
      <path d="M22 18 L42 18 M22 27 L42 27 M22 36 L34 36" stroke="#fff7ea" strokeWidth="4" strokeLinecap="round" />
      <path d="M44 36 L46.5 41.5 L52 42 L47.8 45.6 L49.2 51 L44 48 L38.8 51 L40.2 45.6 L36 42 L41.5 41.5 Z" fill="#fbbf24" />
    </svg>);
  if (appId === "github") return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <circle cx="32" cy="32" r="27" fill="#211227" stroke="#a78bfa" strokeWidth="2.5" />
      <path d="M32 14 L32 34 M23 26 L32 35 L41 26" fill="none" stroke="#fbbf24" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M18 42 L18 50 L46 50 L46 42" fill="none" stroke="#fff7ea" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>);
  if (appId === "relay") return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <circle cx="14" cy="32" r="7" fill="#f59e0b" />
      <circle cx="50" cy="14" r="7" fill="#a78bfa" />
      <circle cx="50" cy="50" r="7" fill="#db2777" />
      <path d="M20 28 L44 17 M20 36 L44 47" stroke="#f6effc" strokeWidth="4" strokeLinecap="round" />
    </svg>);
  return (
    <svg viewBox="0 0 64 64" style={s} aria-hidden="true">
      <path d="M32 6 L38 14 L48 10 L50 21 L60 24 L56 34 L62 42 L53 47 L54 58 L43 56 L37 64 L30 56 L19 59 L18 48 L7 45 L12 35 L5 27 L15 22 L15 11 L26 14 Z" fill="#a78bfa" transform="scale(.94) translate(2 0)" />
      <circle cx="32" cy="34" r="10" fill="#2a1545" />
      <circle cx="32" cy="34" r="5" fill="#f59e0b" />
    </svg>);
}
function FileGlyph({ item, size = 46 }: { item: Item; size?: number }) {
  if (item.kind === "folder") return <AppIcon appId="files" size={size} />;
  const ext = extOf(item.name);
  const color = ["png","jpg","jpeg","gif","webp","bmp"].includes(ext) ? "#db2777"
    : ext === "pdf" ? "#dc2626"
    : ["zip","tar","gz","7z","rar"].includes(ext) ? "#b45309"
    : ["mp4","mov","webm","mkv"].includes(ext) ? "#7c3aed"
    : ["mp3","wav","flac","ogg"].includes(ext) ? "#0f766e" : "#6d28d9";
  return (
    <svg viewBox="0 0 48 60" width={size * 0.8} height={size} aria-hidden="true" style={{ filter: "drop-shadow(0 3px 7px rgba(10,0,25,.3))" }}>
      <path d="M6 2 L32 2 L42 12 L42 54 Q42 58 38 58 L10 58 Q6 58 6 54 Z" fill="#fffaf2" stroke={color} strokeWidth="2.5" />
      <path d="M32 2 L32 12 L42 12" fill="none" stroke={color} strokeWidth="2.5" />
      <text x="24" y="40" textAnchor="middle" fontSize={ext.length > 4 ? 8 : 10} fontWeight="700" fill={color}>{(ext || "file").toUpperCase().slice(0, 5)}</text>
    </svg>);
}

let winSeq = 0;

export function App() {
  const queryClient = useQueryClient();
  const bootstrap = useQuery({ queryKey: ["bootstrap"], queryFn: () => api.bootstrap({}) });
  const [settings, setSettings] = useState<Settings | null>(null);
  const [windows, setWindows] = useState<Win[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [launcher, setLauncher] = useState(false);
  const [palette, setPalette] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [paletteConfirm, setPaletteConfirm] = useState<string | null>(null);
  const [launcherQuery, setLauncherQuery] = useState("");
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [notice, setNotice] = useState<{ msg: string; actionLabel?: string; onAction?: () => void }>({ msg: "" });
  const [clipboard, setClipboard] = useState<Clipboard | null>(null);
  const [collisionAsk, setCollisionAsk] = useState<{ message: string; resolve: (c: Collision) => void } | null>(null);
  const [now, setNow] = useState(new Date());
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 720);
  const [systemDark, setSystemDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);
  const zRef = useRef(10);
  const noticeTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 20000);
    const onResize = () => setIsMobile(window.innerWidth < 720);
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onScheme = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    window.addEventListener("resize", onResize);
    mq.addEventListener("change", onScheme);
    return () => { window.clearInterval(t); window.removeEventListener("resize", onResize); mq.removeEventListener("change", onScheme); };
  }, []);
  useEffect(() => { if (bootstrap.data && !bootstrap.data.locked) setSettings((prev) => prev ?? bootstrap.data.settings); }, [bootstrap.data]);
  useEffect(() => {
    if (settings) document.documentElement.style.fontSize = `${16 * settings.fontScale}px`;
    return () => { document.documentElement.style.fontSize = ""; };
  }, [settings?.fontScale]); // eslint-disable-line react-hooks/exhaustive-deps

  const showNotice = useCallback((msg: string, action?: { label: string; onAction: () => void }) => {
    setNotice({ msg, actionLabel: action?.label, onAction: action?.onAction });
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice({ msg: "" }), action ? 12000 : 6000);
  }, []);
  const [editorRequest, setEditorRequest] = useState<{ fileId: number; nonce: number } | null>(null);
  const [browserRequest, setBrowserRequest] = useState<{ url: string; nonce: number } | null>(null);
  const guardsRef = useRef(new Map<number, () => Promise<boolean>>());
  const zipCancelRef = useRef(false);
  const askCollision = useCallback((message: string) => new Promise<Collision>((resolve) => setCollisionAsk({ message, resolve })), []);

  const saveSettings = useMutation({
    mutationFn: (patch: Partial<Settings>) => api.saveSettings(patch),
    onSuccess: (data) => { setSettings(data.settings); queryClient.invalidateQueries({ queryKey: ["bootstrap"] }); },
    onError: (e) => showNotice(`Settings not saved: ${e instanceof Error ? e.message : "try again"}`),
  });
  const patchSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => (prev ? { ...prev, ...patch } : prev));
    saveSettings.mutate(patch);
  }, [saveSettings]);

  const focusWin = useCallback((id: number) => {
    zRef.current += 1;
    const z = zRef.current;
    setWindows((ws) => ws.map((w) => (w.id === id ? { ...w, z, state: w.state === "minimized" ? "normal" : w.state } : w)));
    setActiveId(id);
  }, []);
  const openApp = useCallback((appId: AppId, opts?: { fileId?: number; fileName?: string; parentId?: number | null; url?: string }) => {
    const app = appById(appId);
    if (appId === "editor" && opts?.fileId != null) {
      setEditorRequest({ fileId: opts.fileId, nonce: Date.now() + Math.random() });
    }
    if (appId === "browser" && opts?.url) {
      setBrowserRequest({ url: opts.url, nonce: Date.now() + Math.random() });
    }
    setWindows((ws) => {
      if (app.singleton) {
        const existing = ws.find((w) => w.appId === appId);
        if (existing) { window.setTimeout(() => focusWin(existing.id), 0); return ws; }
      }
      const cascade = (ws.length % 6) * 30;
      const vw = window.innerWidth, vh = window.innerHeight;
      const w = Math.min(app.w, vw - 24), h = Math.min(app.h, vh - 110);
      const win: Win = {
        id: ++winSeq, appId,
        title: opts?.fileName && appId === "preview" ? `${opts.fileName} — Preview` : app.name,
        x: Math.max(8, Math.min(70 + cascade, vw - w - 8)), y: Math.max(48, Math.min(64 + cascade, vh - h - 90)),
        w, h, z: ++zRef.current, state: "normal", fileId: opts?.fileId, fileName: opts?.fileName,
        appState: opts?.parentId !== undefined ? { parentId: opts.parentId } : undefined,
      };
      window.setTimeout(() => setActiveId(win.id), 0);
      return [...ws, win];
    });
    setLauncher(false); setLauncherQuery("");
  }, [focusWin]);
  const closeWin = useCallback(async (id: number, force = false) => {
    if (!force) {
      const guard = guardsRef.current.get(id);
      if (guard && !(await guard())) return;
    }
    guardsRef.current.delete(id);
    setWindows((ws) => ws.filter((w) => w.id !== id));
    setActiveId((cur) => (cur === id ? null : cur));
  }, []);
  const updateWin = useCallback((id: number, patch: Partial<Win>) => {
    setWindows((ws) => ws.map((w) => (w.id === id ? { ...w, ...patch } : w)));
  }, []);

  // Layout restore: reopen apps/geometry/Files location/Terminal cwd/Editor
  // tabs (saved content only) when enabled in Settings.
  const layoutRestored = useRef(false);
  useEffect(() => {
    if (layoutRestored.current || !bootstrap.data || bootstrap.data.locked || !settings) return;
    layoutRestored.current = true;
    if (!settings.layoutRestore || !bootstrap.data.layout) return;
    try {
      const saved = JSON.parse(bootstrap.data.layout) as Win[];
      const valid = saved.filter((w) => APPS.some((a) => a.id === w.appId)).slice(0, 20);
      if (!valid.length) return;
      const restored = valid.map((w) => ({ ...w, id: ++winSeq, z: ++zRef.current }));
      setWindows(restored);
      const top = [...restored].sort((a, b) => b.z - a.z)[0];
      if (top) setActiveId(top.id);
    } catch { /* a bad layout never blocks the desktop */ }
  }, [bootstrap.data, settings]);
  const layoutSaveTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!layoutRestored.current || !settings?.layoutRestore) return;
    window.clearTimeout(layoutSaveTimer.current);
    layoutSaveTimer.current = window.setTimeout(() => {
      api.saveLayout({ layout: JSON.stringify(windows) }).catch(() => {});
    }, 800);
  }, [windows, settings?.layoutRestore]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((open) => !open);
        setPaletteQuery("");
        setPaletteConfirm(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const downloadItem = useCallback(async (item: { id: number; name: string }) => {
    try {
      const res = await api.getDownload({ id: item.id });
      if (!res.ok) { showNotice(res.message); return; }
      let href: string;
      let revoke = false;
      if (res.text != null) {
        href = URL.createObjectURL(new Blob([res.text], { type: "text/plain" }));
        revoke = true;
      } else if (res.url) {
        try {
          const response = await fetch(res.url);
          if (!response.ok) throw new Error("fetch failed");
          href = URL.createObjectURL(await response.blob());
          revoke = true;
        } catch { href = res.url; }
      } else { showNotice(`"${item.name}" has no stored bytes to download.`); return; }
      const a = document.createElement("a");
      a.href = href; a.download = res.name || item.name;
      document.body.appendChild(a); a.click(); a.remove();
      if (revoke) window.setTimeout(() => URL.revokeObjectURL(href), 4000);
      showNotice(`Downloading "${res.name || item.name}" (${fmtBytes(res.size)}).`);
    } catch {
      showNotice("Download failed. The file is still safe in your workspace.");
    }
  }, [showNotice]);

  const exportZip = useCallback(async (ids: number[] | null, label: string) => {
    zipCancelRef.current = false;
    try {
      showNotice(`Preparing ZIP of ${label}…`);
      const manifest = await api.exportManifest({ ids });
      if (!manifest.ok) { showNotice(manifest.message); return; }
      const files: Record<string, Uint8Array> = {};
      let done = 0;
      for (const entry of manifest.entries) {
        if (zipCancelRef.current) { showNotice("ZIP export cancelled. Nothing was changed."); return; }
        if (entry.isFolder) {
          files[entry.zipPath.replace(/\/?$/, "/")] = new Uint8Array(0);
        } else if (entry.text != null) {
          files[entry.zipPath] = new TextEncoder().encode(entry.text);
        } else if (entry.url) {
          const response = await fetch(entry.url);
          if (!response.ok) throw new Error(`Could not read ${entry.zipPath}`);
          files[entry.zipPath] = new Uint8Array(await response.arrayBuffer());
        } else {
          files[entry.zipPath] = new Uint8Array(0);
        }
        done++;
        if (done % 10 === 0 || done === manifest.entries.length) {
          showNotice(`Zipping ${label}: ${done}/${manifest.entries.length} entries…`,
            { label: "Cancel", onAction: () => { zipCancelRef.current = true; } });
        }
      }
      // Embed a checksum manifest so any copy of this ZIP can be verified
      // byte for byte in Ghost Recovery (or with sha256sum -c SHA256SUMS.txt).
      const manifestFiles: { path: string; size: number; sha256: string; label: string; version: number }[] = [];
      for (const entry of manifest.entries) {
        if (entry.isFolder) continue;
        const bytes = files[entry.zipPath] ?? new Uint8Array(0);
        let sha = "unavailable";
        try {
          const digest = await crypto.subtle.digest("SHA-256", bytes.buffer as ArrayBuffer);
          sha = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
        } catch { /* checksum stays labelled unavailable */ }
        manifestFiles.push({ path: entry.zipPath, size: bytes.length, sha256: sha, label: entry.label, version: entry.version });
      }
      const manifestDoc = {
        app: "Ghost Shell OS", kind: "workspace-export", exportedAt: new Date().toISOString(),
        entries: manifest.entries.length, totalBytes: manifest.totalBytes,
        excludedNeverHere: manifest.excludedNever,
        note: "Never Here items and Trash are excluded. Verify with Ghost Recovery or sha256sum -c SHA256SUMS.txt.",
        files: manifestFiles,
      };
      files["MANIFEST.json"] = new TextEncoder().encode(JSON.stringify(manifestDoc, null, 2));
      files["SHA256SUMS.txt"] = new TextEncoder().encode(
        manifestFiles.map((f) => `${f.sha256}  ${f.path}`).join("\n") + "\n");
      const zipped = zipSync(files, { level: 6 });
      const href = URL.createObjectURL(new Blob([zipped.buffer as ArrayBuffer], { type: "application/zip" }));
      const a = document.createElement("a");
      a.href = href; a.download = "ghost-shell-workspace.zip";
      document.body.appendChild(a); a.click(); a.remove();
      window.setTimeout(() => URL.revokeObjectURL(href), 4000);
      showNotice(`ZIP ready: ${manifest.entries.length} entries, ${fmtBytes(manifest.totalBytes)} before compression, with MANIFEST.json + SHA256SUMS.txt. Trash${manifest.excludedNever ? ` and ${manifest.excludedNever} Never Here item${manifest.excludedNever === 1 ? "" : "s"}` : ""} excluded.`);
      api.recordRecovery({ event: "export", detail: `${manifest.entries.length} entries, ${manifest.totalBytes} bytes` }).catch(() => {});
    } catch (e) {
      showNotice(e instanceof Error ? `ZIP export failed: ${e.message}` : "ZIP export failed.");
    }
  }, [showNotice]);

  if (bootstrap.isPending || (!bootstrap.data?.locked && !settings)) {
    return <div className="os-root flex h-full min-h-screen items-center justify-center" data-theme="dark" style={{ background: WALLPAPERS["ember-fox"]?.css }}>
      <div className="flex flex-col items-center gap-3 text-[#fff7ea]"><FoxMark size={84} /><p className="font-semibold">Waking Ghost…</p></div>
    </div>;
  }
  if (bootstrap.error || !bootstrap.data) {
    return <div className="flex min-h-screen items-center justify-center bg-[#160b24] p-6 text-center text-[#f6effc]">
      <div><FoxMark size={72} /><p className="mt-3 font-semibold">Ghost Shell OS could not start.</p>
      <button type="button" className="btn mt-4" onClick={() => bootstrap.refetch()}>Try again</button></div>
    </div>;
  }
  const data = bootstrap.data;
  if (data.locked || !settings) {
    return <div className="flex min-h-screen items-center justify-center p-6 text-center" style={{ background: WALLPAPERS["ember-fox"]?.css }}>
      <div className="rounded-2xl border border-[#4a2f6e] bg-[#241335]/90 p-8 text-[#f6effc] shadow-2xl">
        <div className="flex justify-center"><FoxMark size={76} /></div>
        <h1 className="mt-3 text-xl font-bold">Ghost Shell OS is locked</h1>
        <p className="mt-2 max-w-xs text-sm text-[#c4b2dd]">This desktop belongs to its owner. Sign in as the owner to open it.</p>
      </div>
    </div>;
  }

  const theme = settings.theme === "auto" ? (systemDark ? "dark" : "light") : settings.theme;
  const wallpaperCss = settings.wallpaper === "custom" && data.wallpaperUrl
    ? `center / cover no-repeat url("${data.wallpaperUrl}")`
    : (WALLPAPERS[settings.wallpaper]?.css ?? WALLPAPERS["ember-fox"]?.css);
  const usagePct = Math.min(100, (data.usageBytes / data.config.quotaBytes) * 100);
  const dockApps = [...settings.pinnedApps.filter((id) => APPS.some((a) => a.id === id)),
    ...APPS.map((a) => a.id).filter((id) => !settings.pinnedApps.includes(id) && windows.some((w) => w.appId === id))];
  const clock = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const dateLine = now.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });

  const shell = {
    openApp, showNotice, askCollision, clipboard, setClipboard, downloadItem, exportZip,
    openMenu: (x: number, y: number, items: MenuState["items"]) => setMenu({ x: Math.min(x, window.innerWidth - 220), y: Math.min(y, window.innerHeight - 260), items }),
    closeMenu: () => setMenu(null),
    refreshUsage: () => queryClient.invalidateQueries({ queryKey: ["bootstrap"] }),
  };

  return (
    <div className={`os-root relative h-full min-h-screen overflow-hidden ${settings.animations && !settings.lowEnergy ? "os-anim" : ""} ${settings.lowEnergy ? "os-low" : ""}`}
      data-theme={theme}
      style={{ background: wallpaperCss, ["--accent" as string]: settings.accent }}
      onClick={() => setMenu(null)}
      onContextMenu={(e) => {
        if ((e.target as HTMLElement).closest(".os-window, .dock, .desktop-icon, .menu")) return;
        e.preventDefault();
        shell.openMenu(e.clientX, e.clientY, [
          { label: "Open Files", action: () => openApp("files") },
          { label: "Change wallpaper", action: () => {
              const keys = Object.keys(WALLPAPERS);
              const next = keys[(keys.indexOf(settings.wallpaper) + 1) % keys.length] ?? "ember-fox";
              patchSettings({ wallpaper: next });
            } },
          { label: "Settings", action: () => openApp("settings") },
        ]);
      }}>
      {/* status summary */}
      <header className="absolute inset-x-0 top-0 z-[90] flex items-start justify-between gap-2 p-3 pt-safe">
        <div className="rounded-xl bg-[#160b24]/55 px-3 py-2 text-[#fff7ea] backdrop-blur-md">
          <p className="text-sm font-bold leading-tight">Ghost · Ghost Shell OS</p>
          <p className="tnum text-xs text-[#e9d5ff]">{dateLine} · {clock}</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="rounded-xl bg-[#160b24]/55 px-3 py-2 text-left text-[#fff7ea] backdrop-blur-md"
            aria-label={`Workspace storage ${fmtBytes(data.usageBytes)} of ${fmtBytes(data.config.quotaBytes)} used. Open Files.`}
            onClick={() => openApp("files")}>
            <span className="tnum block text-xs font-semibold">{fmtBytes(data.usageBytes)} / {fmtBytes(data.config.quotaBytes)}</span>
            <span className="mt-1 block h-1.5 w-28 overflow-hidden rounded-full bg-white/25">
              <span className="block h-full rounded-full" style={{ width: `${Math.max(usagePct, data.usageBytes > 0 ? 2 : 0)}%`, background: usagePct >= 90 ? "#f87171" : usagePct >= 70 ? "#fb923c" : "#f59e0b" }} />
            </span>
          </button>
          {data.trashCount > 0 && (
            <button type="button" className="rounded-xl bg-[#160b24]/55 px-3 py-2.5 text-sm font-semibold text-[#fff7ea] backdrop-blur-md"
              aria-label={`Open Trash, ${data.trashCount} items, ${fmtBytes(data.trashBytes)}`}
              onClick={() => openApp("trash")}>Trash {data.trashCount}</button>
          )}
          <button type="button" className="hidden rounded-xl bg-[#160b24]/55 px-3 py-2.5 text-sm font-semibold text-[#fff7ea] backdrop-blur-md sm:block"
            aria-label="Open System" onClick={() => openApp("system")}>System</button>
          <button type="button" className="rounded-xl bg-[#160b24]/55 px-3 py-2.5 text-sm font-semibold text-[#fff7ea] backdrop-blur-md"
            aria-label="Open Ghost Command palette" onClick={() => { setPalette(true); setPaletteQuery(""); setPaletteConfirm(null); }}>
            Command
          </button>
          <button type="button" className="rounded-xl bg-[#160b24]/55 px-3 py-2.5 text-sm font-semibold text-[#fff7ea] backdrop-blur-md"
            aria-label={settings.lowEnergy ? "Turn off low-energy mode" : "Turn on low-energy mode"}
            aria-pressed={settings.lowEnergy}
            onClick={() => patchSettings({ lowEnergy: !settings.lowEnergy })}>
            {settings.lowEnergy ? "Low-energy ✓" : "Low-energy"}
          </button>
          <button type="button" className="rounded-xl bg-[#160b24]/55 px-3 py-2.5 text-sm font-semibold text-[#fff7ea] backdrop-blur-md"
            aria-label="Open launcher" onClick={() => setLauncher(true)}>Apps</button>
        </div>
      </header>

      {/* fox watermark */}
      <div className="pointer-events-none absolute bottom-24 right-4 hidden text-right sm:block" aria-hidden="true">
        <div className="flex justify-end"><FoxMark size={150} opacity={0.5} /></div>
        <p className="mt-1 text-2xl font-extrabold tracking-wide" style={{ color: "rgba(255,247,234,0.55)", textShadow: "0 2px 14px rgba(10,0,25,.6)" }}>
          Ghost Shell OS
        </p>
        <p className="text-sm font-semibold" style={{ color: "rgba(255,247,234,0.45)" }}>owner@ghost · v:/</p>
      </div>

      {/* desktop icons */}
      <DesktopIcons settings={settings} patchSettings={patchSettings} openApp={openApp} shell={shell} isMobile={isMobile} />

      {/* windows */}
      {windows.filter((w) => w.state !== "minimized").map((win) => (
        <WindowFrame key={win.id} win={win} active={activeId === win.id} isMobile={isMobile}
          onFocus={() => focusWin(win.id)} onClose={() => closeWin(win.id)} update={updateWin}>
          {win.appId === "files" && <FilesApp shell={shell}
            initialParentId={win.appState?.parentId ?? null}
            onParentChange={(parentId) => updateWin(win.id, { appState: { ...win.appState, parentId } })} />}
          {win.appId === "terminal" && <TerminalApp
            active={activeId === win.id && win.state !== "minimized"} isMobile={isMobile}
            fontSize={settings.terminalFontSize} chips={settings.terminalChips}
            initialCwd={win.appState?.cwd}
            onCwdChange={(cwd) => updateWin(win.id, { appState: { ...win.appState, cwd } })}
            onOpen={(intent: TerminalOpenIntent) => {
              if (intent.app === "files") openApp("files", { parentId: intent.parentId });
              else if (intent.app === "editor" && intent.fileId != null) openApp("editor", { fileId: intent.fileId, fileName: intent.fileName ?? undefined });
              else if (intent.fileId != null) openApp("preview", { fileId: intent.fileId, fileName: intent.fileName ?? undefined });
            }} />}
          {win.appId === "editor" && <EditorApp
            settings={settings} theme={theme} openRequest={editorRequest}
            initialFileIds={win.appState?.editorFileIds}
            showNotice={showNotice}
            onTabsChange={(editorFileIds) => {
              const prev = win.appState?.editorFileIds ?? [];
              if (JSON.stringify(prev) !== JSON.stringify(editorFileIds)) {
                updateWin(win.id, { appState: { ...win.appState, editorFileIds } });
              }
            }}
            registerGuard={(guard) => {
              if (guard) guardsRef.current.set(win.id, guard);
              else guardsRef.current.delete(win.id);
            }}
            closeWindow={() => void closeWin(win.id, true)}
            patchSettings={patchSettings} />}
          {win.appId === "preview" && <PreviewApp shell={shell} fileId={win.fileId} />}
          {win.appId === "system" && <SystemApp active={activeId === win.id && win.state !== "minimized"}
            openApp={(id) => openApp(id as AppId)} />}
          {win.appId === "trash" && <TrashApp shell={{
            showNotice, askCollision,
            openPreview: (item) => openApp("preview", { fileId: item.id, fileName: item.name }),
            download: (item) => void downloadItem(item),
          }} />}
          {win.appId === "settings" && <SettingsApp shell={shell} data={data} settings={settings} patchSettings={patchSettings} />}
          {win.appId === "browser" && <BrowserApp showNotice={showNotice} openRequest={browserRequest}
            onTitleChange={(title) => { if (win.title !== title) updateWin(win.id, { title }); }} />}
          {win.appId === "showcase" && <ShowcaseApp showNotice={showNotice} />}
          {win.appId === "prompts" && <PromptLibraryApp showNotice={showNotice} />}
          {win.appId === "github" && <GitHubInstallApp showNotice={showNotice} openApp={(id) => openApp(id as AppId)} />}
          {(DESK_APPS as readonly string[]).includes(win.appId) && (
            <DeskApp appId={win.appId as DeskAppId} showNotice={showNotice} />
          )}
          {(CONSENSUS_APPS as readonly string[]).includes(win.appId) && (
            <ConsensusApp appId={win.appId as ConsensusAppId} shell={{
              openApp: (id, opts) => openApp(id as AppId, opts),
              showNotice,
              exportZip: () => exportZip(null, "the whole workspace"),
              applyRealm: (name, apps) => {
                patchSettings({ activeRealm: name });
                apps.forEach((id, i) => window.setTimeout(() => openApp(id as AppId), i * 120));
                showNotice(`Realm "${name}": opening ${apps.length} windows. Your other windows stay open.`);
              },
              appList: APPS.map((a) => ({ id: a.id, name: a.name })),
              lowEnergy: settings.lowEnergy,
              toggleLowEnergy: () => patchSettings({ lowEnergy: !settings.lowEnergy }),
            }} />
          )}
        </WindowFrame>
      ))}

      {/* launcher */}
      {launcher && (
        <div className="absolute inset-0 z-[120] flex items-start justify-center bg-[#160b24]/45 p-4 pt-20 backdrop-blur-sm"
          onClick={() => setLauncher(false)} role="dialog" aria-label="Launcher">
          <div className="os-window w-full max-w-md p-4" onClick={(e) => e.stopPropagation()}>
            <label className="sr-only" htmlFor="launcher-search">Search apps</label>
            <input id="launcher-search" autoFocus className="field w-full" placeholder="Search apps…"
              value={launcherQuery} onChange={(e) => setLauncherQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setLauncher(false);
                if (e.key === "Enter") {
                  const first = APPS.find((a) => a.name.toLowerCase().includes(launcherQuery.trim().toLowerCase()));
                  if (first) openApp(first.id);
                }
              }} />
            <div className="mt-3 grid grid-cols-3 gap-2">
              {APPS.filter((a) => a.name.toLowerCase().includes(launcherQuery.trim().toLowerCase())).map((app) => (
                <button key={app.id} type="button" className="flex flex-col items-center gap-1 rounded-xl p-3 font-semibold hover:bg-[var(--chip)]"
                  onClick={() => openApp(app.id)}>
                  <AppIcon appId={app.id} size={48} />{app.name}
                </button>
              ))}
            </div>
            {APPS.every((a) => !a.name.toLowerCase().includes(launcherQuery.trim().toLowerCase())) &&
              <p className="py-4 text-center text-sm text-[var(--dim)]">No apps match “{launcherQuery}”.</p>}
          </div>
        </div>
      )}

      {/* Ghost Command palette (Ctrl/Cmd+K): allowlisted actions only,
          each with a preview; destructive ones need a second confirm. */}
      {palette && (() => {
        const q = paletteQuery.trim().toLowerCase();
        const commands = [
          ...APPS.map((app) => ({
            id: `open-${app.id}`, label: `Open ${app.name}`,
            preview: app.opens, destructive: false,
            run: () => openApp(app.id),
          })),
          { id: "low-energy", label: settings.lowEnergy ? "Turn off low-energy mode" : "Turn on low-energy mode",
            preview: "Bigger targets, higher contrast, reduced motion, autosaving drafts.", destructive: false,
            run: () => patchSettings({ lowEnergy: !settings.lowEnergy }) },
          { id: "export-zip", label: "Export workspace ZIP with checksums",
            preview: "Downloads a ZIP with MANIFEST.json + SHA256SUMS.txt. Trash and Never Here excluded.", destructive: false,
            run: () => void exportZip(null, "the whole workspace") },
          { id: "realm-housing", label: "Enter Housing realm",
            preview: "Opens Tonight, Housing War Room, Money Glance, Ghost Relay.", destructive: false,
            run: () => { patchSettings({ activeRealm: "Housing" }); ["tonight", "housing", "money", "relay"].forEach((id, i) => window.setTimeout(() => openApp(id as AppId), i * 120)); } },
          { id: "realm-creative", label: "Enter Purple Room realm",
            preview: "Opens Purple Room, Ghost Fox Vault, TransPower Desk, Editor.", destructive: false,
            run: () => { patchSettings({ activeRealm: "Purple Room" }); ["purpleroom", "ghostfox", "transpower", "editor"].forEach((id, i) => window.setTimeout(() => openApp(id as AppId), i * 120)); } },
          { id: "empty-trash", label: "Empty Trash forever…",
            preview: `Permanently deletes ${data.trashCount} trashed item${data.trashCount === 1 ? "" : "s"} (${fmtBytes(data.trashBytes)}). Cannot be undone. Refused while the Trust gate is paused.`,
            destructive: true,
            run: () => {
              void api.emptyTrash({}).then((res) => {
                showNotice(res.message);
                queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
                queryClient.invalidateQueries({ queryKey: ["trash"] });
              }).catch(() => showNotice("Empty Trash failed. Nothing was deleted."));
            } },
        ].filter((c) => !q || c.label.toLowerCase().includes(q) || c.preview.toLowerCase().includes(q));
        const choose = (cmd: (typeof commands)[number]) => {
          if (cmd.destructive && paletteConfirm !== cmd.id) { setPaletteConfirm(cmd.id); return; }
          setPalette(false); setPaletteConfirm(null);
          cmd.run();
        };
        return (
          <div className="absolute inset-0 z-[130] flex items-start justify-center bg-[#160b24]/50 p-4 pt-16 backdrop-blur-sm"
            onClick={() => setPalette(false)} role="dialog" aria-label="Ghost Command palette">
            <div className="os-window w-full max-w-lg p-4" onClick={(e) => e.stopPropagation()}>
              <label className="sr-only" htmlFor="palette-search">Ghost Command — type to filter allowlisted actions</label>
              <input id="palette-search" autoFocus className="field w-full" placeholder="Ghost Command — open, export, realm… (Ctrl/Cmd+K)"
                value={paletteQuery} onChange={(e) => { setPaletteQuery(e.target.value); setPaletteConfirm(null); }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setPalette(false);
                  if (e.key === "Enter" && commands[0]) choose(commands[0]);
                }} />
              <p className="mt-2 text-xs text-[var(--dim)]">
                Allowlisted actions only — no shell, no sending, posting, or paying.
                Destructive actions show a preview and need a second tap.
              </p>
              <ul className="scroll-thin mt-2 max-h-[52vh] divide-y divide-[var(--border)] overflow-y-auto">
                {commands.map((cmd) => (
                  <li key={cmd.id}>
                    <button type="button" className="flex w-full flex-col items-start gap-0.5 rounded-lg px-3 py-2.5 text-left hover:bg-[var(--chip)]"
                      aria-label={paletteConfirm === cmd.id ? `Confirm: ${cmd.label}` : cmd.label}
                      onClick={() => choose(cmd)}>
                      <span className="font-semibold" style={cmd.destructive ? { color: "#dc2626" } : undefined}>
                        {paletteConfirm === cmd.id ? `Confirm — ${cmd.label}` : cmd.label}
                      </span>
                      <span className="text-sm text-[var(--dim)]">{cmd.preview}</span>
                    </button>
                  </li>
                ))}
                {commands.length === 0 && (
                  <li className="py-4 text-center text-sm text-[var(--dim)]">No allowlisted command matches “{paletteQuery}”.</li>
                )}
              </ul>
            </div>
          </div>
        );
      })()}

      {/* dock */}
      <nav aria-label="Dock" className={`dock absolute z-[95] flex max-w-[96vw] gap-1 overflow-x-auto rounded-2xl border border-white/20 bg-[#160b24]/60 p-1.5 shadow-2xl backdrop-blur-md ${
        !isMobile && settings.dockPosition === "left" ? "left-3 top-1/2 -translate-y-1/2 flex-col" :
        !isMobile && settings.dockPosition === "right" ? "right-3 top-1/2 -translate-y-1/2 flex-col" :
        "bottom-3 left-1/2 -translate-x-1/2"}`} style={{ marginBottom: "env(safe-area-inset-bottom)" }}>
        <button type="button" className="dock-btn" aria-label="Open launcher" onClick={() => setLauncher(true)}>
          <FoxMark size={38} />
        </button>
        {dockApps.map((appId) => {
          const app = appById(appId);
          const appWins = windows.filter((w) => w.appId === appId);
          const focused = appWins.some((w) => w.id === activeId && w.state !== "minimized");
          return (
            <button key={appId} type="button" className={`dock-btn ${focused ? "focused" : ""}`}
              aria-label={`${app.name}${appWins.length ? `, ${appWins.length} window${appWins.length > 1 ? "s" : ""} open` : ""}`}
              onClick={() => {
                if (!appWins.length) { openApp(app.id); return; }
                const top = [...appWins].sort((a, b) => b.z - a.z)[0];
                if (!top) return;
                if (focused && top.state !== "minimized") { updateWin(top.id, { state: "minimized" }); setActiveId(null); }
                else focusWin(top.id);
              }}
              onContextMenu={(e) => {
                e.preventDefault(); e.stopPropagation();
                const pinned = settings.pinnedApps.includes(appId);
                shell.openMenu(e.clientX, e.clientY, [
                  { label: `Open ${app.name}`, action: () => openApp(app.id) },
                  { label: pinned ? `Unpin ${app.name} from dock` : `Pin ${app.name} to dock`,
                    action: () => patchSettings({ pinnedApps: pinned ? settings.pinnedApps.filter((p) => p !== appId) : [...settings.pinnedApps, appId] }) },
                  { label: `Close ${app.name} windows`, disabled: !appWins.length,
                    action: () => appWins.forEach((w) => closeWin(w.id)) },
                ]);
              }}>
              <AppIcon appId={appId} size={40} />
              {appWins.length > 0 && <span aria-hidden="true" className="absolute bottom-1 h-1.5 w-1.5 rounded-full" style={{ background: focused ? "#f59e0b" : "#e9d5ff" }} />}
            </button>
          );
        })}
      </nav>

      {menu && (
        <div className="menu" style={{ left: menu.x, top: menu.y }} role="menu" onClick={(e) => e.stopPropagation()}>
          {menu.items.map((item) => (
            <button key={item.label} type="button" role="menuitem" disabled={item.disabled}
              onClick={() => { setMenu(null); item.action(); }}>{item.label}</button>
          ))}
        </div>
      )}

      {collisionAsk && (
        <div className="absolute inset-0 z-[150] flex items-end justify-center bg-[#160b24]/50 p-4 sm:items-center" role="alertdialog" aria-label="Name collision">
          <div className="os-window w-full max-w-sm p-5">
            <h2 className="text-lg font-bold">Name already taken</h2>
            <p className="mt-2 text-sm text-[var(--dim)]">{collisionAsk.message} Nothing will be overwritten without your say-so.</p>
            <div className="mt-4 flex flex-col gap-2">
              <button type="button" autoFocus className="btn btn-primary justify-center"
                onClick={() => { collisionAsk.resolve("keepBoth"); setCollisionAsk(null); }}>Keep both</button>
              <button type="button" className="btn justify-center"
                onClick={() => { collisionAsk.resolve("replace"); setCollisionAsk(null); }}>Replace</button>
              <button type="button" className="btn btn-ghost justify-center"
                onClick={() => { collisionAsk.resolve("cancel"); setCollisionAsk(null); }}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {notice.msg && (
        <div role="status" className="absolute bottom-24 left-1/2 z-[140] flex w-[min(92vw,520px)] -translate-x-1/2 items-center gap-3 rounded-xl border border-[#4a2f6e] bg-[#241335] px-4 py-3 text-sm font-medium text-[#f6effc] shadow-2xl">
          <span className="min-w-0 flex-1">{notice.msg}</span>
          {notice.actionLabel && notice.onAction && (
            <button type="button" className="btn btn-primary flex-none px-3"
              onClick={() => { notice.onAction?.(); setNotice({ msg: "" }); }}>
              {notice.actionLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

type Shell = {
  openApp: (appId: AppId, opts?: { fileId?: number; fileName?: string; parentId?: number | null; url?: string }) => void;
  showNotice: (msg: string, action?: { label: string; onAction: () => void }) => void;
  downloadItem: (item: { id: number; name: string }) => Promise<void>;
  exportZip: (ids: number[] | null, label: string) => Promise<void>;
  askCollision: (message: string) => Promise<Collision>;
  clipboard: Clipboard | null;
  setClipboard: (c: Clipboard | null) => void;
  openMenu: (x: number, y: number, items: MenuState["items"]) => void;
  closeMenu: () => void;
  refreshUsage: () => void;
};

function DesktopIcons({ settings, patchSettings, openApp, shell, isMobile }: {
  settings: Settings; patchSettings: (p: Partial<Settings>) => void;
  openApp: Shell["openApp"]; shell: Shell; isMobile: boolean;
}) {
  const drag = useRef<{ appId: string; startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null);
  const [dragPos, setDragPos] = useState<Record<string, { x: number; y: number }>>({});
  const posFor = (appId: string, i: number) =>
    dragPos[appId] ?? settings.iconPositions[appId] ?? (isMobile
      ? { x: 10 + (i % 4) * 88, y: 92 + Math.floor(i / 4) * 100 }
      : { x: 14 + Math.floor(i / 6) * 92, y: 92 + (i % 6) * 104 });
  if (isMobile) {
    // Phone: a scrollable icon grid so every app stays reachable above the dock.
    return (
      <div className="scroll-thin absolute inset-0 overflow-y-auto px-2 pb-28 pt-24" aria-label="Desktop">
        <div className="grid grid-cols-4 justify-items-center gap-y-2">
          {APPS.map((app) => (
            <button key={app.id} type="button" className="desktop-icon"
              aria-label={`Open ${app.name}`}
              onClick={() => openApp(app.id)}
              onContextMenu={(e) => {
                e.preventDefault(); e.stopPropagation();
                shell.openMenu(e.clientX, e.clientY, [
                  { label: `Open ${app.name}`, action: () => openApp(app.id) },
                  { label: "Settings", action: () => openApp("settings") },
                ]);
              }}>
              <AppIcon appId={app.id} size={50} />
              <span>{app.name}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="absolute inset-0" aria-label="Desktop">
      {APPS.map((app, i) => {
        const pos = posFor(app.id, i);
        return (
          <button key={app.id} type="button" className="desktop-icon absolute"
            style={{ left: pos.x, top: pos.y }}
            aria-label={`Open ${app.name}`}
            onPointerDown={(e) => {
              if (isMobile) return;
              drag.current = { appId: app.id, startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y, moved: false };
              (e.target as HTMLElement).setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || d.appId !== app.id) return;
              const dx = e.clientX - d.startX, dy = e.clientY - d.startY;
              if (Math.abs(dx) + Math.abs(dy) > 6) d.moved = true;
              if (d.moved) setDragPos((p) => ({ ...p, [app.id]: { x: Math.max(0, d.origX + dx), y: Math.max(70, d.origY + dy) } }));
            }}
            onPointerUp={() => {
              const d = drag.current;
              drag.current = null;
              if (d?.moved) {
                const cur = dragPos[app.id] ?? pos;
                const snapped = { x: Math.round(cur.x / 92) * 92 + 14, y: Math.max(92, Math.round((cur.y - 92) / 104) * 104 + 92) };
                patchSettings({ iconPositions: { ...settings.iconPositions, [app.id]: snapped } });
                setDragPos((p) => { const next = { ...p }; delete next[app.id]; return next; });
              }
            }}
            onClick={() => { if (!drag.current?.moved) openApp(app.id); }}
            onContextMenu={(e) => {
              e.preventDefault(); e.stopPropagation();
              shell.openMenu(e.clientX, e.clientY, [
                { label: `Open ${app.name}`, action: () => openApp(app.id) },
                { label: "Change wallpaper", action: () => {
                    const keys = Object.keys(WALLPAPERS);
                    patchSettings({ wallpaper: keys[(keys.indexOf(settings.wallpaper) + 1) % keys.length] ?? "ember-fox" });
                  } },
                { label: "Settings", action: () => openApp("settings") },
              ]);
            }}>
            <AppIcon appId={app.id} size={50} />
            <span>{app.name}</span>
          </button>
        );
      })}
    </div>
  );
}

function WindowFrame({ win, active, isMobile, onFocus, onClose, update, children }: {
  win: Win; active: boolean; isMobile: boolean;
  onFocus: () => void; onClose: () => void; update: (id: number, patch: Partial<Win>) => void;
  children: ReactNode;
}) {
  const app = appById(win.appId);
  const dragRef = useRef<{ mode: string; startX: number; startY: number; orig: Win } | null>(null);
  const maximized = win.state === "maximized" || isMobile;
  const style = maximized
    ? { left: 0, top: isMobile ? 0 : 0, width: "100%", height: isMobile ? "calc(100% - 76px)" : "calc(100% - 76px)", zIndex: win.z, borderRadius: isMobile ? 0 : undefined }
    : { left: win.x, top: win.y, width: win.w, height: win.h, zIndex: win.z };
  const startDrag = (mode: string) => (e: RPointerEvent) => {
    if (maximized) return;
    e.preventDefault(); onFocus();
    dragRef.current = { mode, startX: e.clientX, startY: e.clientY, orig: { ...win } };
    const move = (ev: PointerEvent) => {
      const d = dragRef.current; if (!d) return;
      const dx = ev.clientX - d.startX, dy = ev.clientY - d.startY;
      const o = d.orig;
      if (d.mode === "move") {
        update(win.id, {
          x: Math.max(-o.w + 120, Math.min(o.x + dx, window.innerWidth - 80)),
          y: Math.max(0, Math.min(o.y + dy, window.innerHeight - 110)),
        });
      } else {
        let { x, y, w, h } = o;
        if (d.mode.includes("e")) w = Math.max(app.minW, o.w + dx);
        if (d.mode.includes("s")) h = Math.max(app.minH, o.h + dy);
        if (d.mode.includes("w")) { w = Math.max(app.minW, o.w - dx); x = o.x + (o.w - w); }
        if (d.mode.includes("n")) { h = Math.max(app.minH, o.h - dy); y = o.y + (o.h - h); }
        update(win.id, { x, y, w: Math.min(w, window.innerWidth), h: Math.min(h, window.innerHeight - 80) });
      }
    };
    const up = () => { dragRef.current = null; window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const handle = (mode: string, cls: string, cursor: string) => !maximized && (
    <div key={mode} aria-hidden="true" className={`absolute z-20 ${cls}`} style={{ cursor }} onPointerDown={startDrag(mode)} />
  );
  return (
    <section className="os-window absolute" style={style} aria-label={`${win.title} window`}
      onPointerDown={onFocus}>
      {handle("n", "left-3 right-3 top-0 h-1.5", "ns-resize")}
      {handle("s", "bottom-0 left-3 right-3 h-1.5", "ns-resize")}
      {handle("w", "bottom-3 left-0 top-3 w-1.5", "ew-resize")}
      {handle("e", "bottom-3 right-0 top-3 w-1.5", "ew-resize")}
      {handle("nw", "left-0 top-0 h-4 w-4", "nwse-resize")}
      {handle("ne", "right-0 top-0 h-4 w-4", "nesw-resize")}
      {handle("sw", "bottom-0 left-0 h-4 w-4", "nesw-resize")}
      {handle("se", "bottom-0 right-0 h-4 w-4", "nwse-resize")}
      <div className={`flex items-center gap-2 border-b border-[var(--border)] px-3 py-1.5 ${active ? "" : "opacity-75"}`}
        style={{ background: "var(--surface2)", touchAction: "none" }}
        onPointerDown={(e) => { if (!(e.target as HTMLElement).closest("button")) startDrag("move")(e); }}
        onDoubleClick={() => { if (!isMobile) update(win.id, { state: win.state === "maximized" ? "normal" : "maximized" }); }}>
        <AppIcon appId={win.appId} size={22} />
        <h2 className="min-w-0 flex-1 truncate text-sm font-bold">{win.title}</h2>
        <button type="button" className="icon-btn" aria-label={`Minimize ${win.title}`}
          onClick={() => update(win.id, { state: "minimized" })}>−</button>
        {!isMobile && (
          <button type="button" className="icon-btn" aria-label={win.state === "maximized" ? `Restore ${win.title}` : `Maximize ${win.title}`}
            onClick={() => update(win.id, { state: win.state === "maximized" ? "normal" : "maximized" })}>▢</button>
        )}
        <button type="button" className="icon-btn" aria-label={`Close ${win.title}`} onClick={onClose}>✕</button>
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </section>
  );
}

// ---------------- Files ----------------
interface UploadJob { name: string; pct: number; status: string; uploadId?: string; cancelled?: boolean }

const EDITABLE_EXT = new Set(["txt","md","markdown","json","csv","tsv","log","xml","html","htm","svg","css","ts","tsx","jsx","js","mjs","cjs","py","rb","go","rs","java","c","h","cpp","hpp","cs","php","swift","kt","yml","yaml","toml","ini","cfg","text","rtf","sql"]);
const isEditable = (item: Item) => item.kind === "file" && (EDITABLE_EXT.has(extOf(item.name)) || extOf(item.name) === "") && item.size <= 2 * 1024 * 1024;

function FilesApp({ shell, initialParentId, onParentChange }: {
  shell: Shell; initialParentId?: number | null;
  onParentChange?: (parentId: number | null) => void;
}) {
  const queryClient = useQueryClient();
  const [location, setLocation] = useState<"workspace" | "recent">("workspace");
  const [parentId, setParentId] = useState<number | null>(initialParentId ?? null);
  const [history, setHistory] = useState<(number | null)[]>([initialParentId ?? null]);
  const [histIdx, setHistIdx] = useState(0);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [sortKey, setSortKey] = useState<"name" | "size" | "type" | "modified">("name");
  const [sortDir, setSortDir] = useState<1 | -1>(1);
  const [foldersFirst, setFoldersFirst] = useState(true);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [recursive, setRecursive] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const anchor = useRef<number | null>(null);
  const [renaming, setRenaming] = useState<{ id: number; value: string } | null>(null);
  const [creating, setCreating] = useState<{ kind: "file" | "folder"; value: string } | null>(null);
  const [details, setDetails] = useState<Item | null>(null);
  const [jobs, setJobs] = useState<UploadJob[]>([]);
  const [dropActive, setDropActive] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const jobsRef = useRef<UploadJob[]>([]);
  jobsRef.current = jobs;

  const searching = searchOpen && query.trim().length > 0;
  const list = useQuery({ queryKey: ["items", parentId], queryFn: () => api.listItems({ parentId }) });
  const recent = useQuery({
    queryKey: ["recent"], enabled: location === "recent" && !searching,
    queryFn: () => api.listRecent({ limit: 100 }),
  });
  const search = useQuery({
    queryKey: ["search", query, parentId, recursive], enabled: searching,
    queryFn: () => api.searchItems({ query, parentId, recursive }),
  });
  const rawItems = searching ? (search.data?.items ?? []) : location === "recent" ? (recent.data?.items ?? []) : (list.data?.items ?? []);
  const items = useMemo(() => {
    const sorted = [...rawItems].sort((a, b) => {
      if (foldersFirst && a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
      let cmp = 0;
      if (sortKey === "name") cmp = a.name.localeCompare(b.name, undefined, { numeric: true });
      else if (sortKey === "size") cmp = a.size - b.size;
      else if (sortKey === "type") cmp = kindLabel(a).localeCompare(kindLabel(b)) || a.name.localeCompare(b.name);
      else cmp = a.updatedAt.localeCompare(b.updatedAt);
      return cmp * sortDir;
    });
    return sorted;
  }, [rawItems, sortKey, sortDir, foldersFirst]);

  const invalidate = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["items"] });
    queryClient.invalidateQueries({ queryKey: ["search"] });
    queryClient.invalidateQueries({ queryKey: ["recent"] });
    queryClient.invalidateQueries({ queryKey: ["trash"] });
    queryClient.invalidateQueries({ queryKey: ["system"] });
    shell.refreshUsage();
  }, [queryClient, shell]);

  const navigate = (id: number | null) => {
    setLocation("workspace");
    setParentId(id); onParentChange?.(id); setSelected(new Set()); setQuery("");
    setHistory((h) => [...h.slice(0, histIdx + 1), id]);
    setHistIdx((i) => i + 1);
  };
  const goHistory = (delta: number) => {
    const next = histIdx + delta;
    if (next < 0 || next >= history.length) return;
    setHistIdx(next); setParentId(history[next] ?? null); setSelected(new Set());
  };
  const openItem = (item: Item) => {
    if (item.kind === "folder") navigate(item.id);
    else if (isEditable(item)) shell.openApp("editor", { fileId: item.id, fileName: item.name });
    else shell.openApp("preview", { fileId: item.id, fileName: item.name });
  };
  const trashSelection = async (ids: number[]) => {
    if (!ids.length) return;
    const res = await api.trashItems({ ids });
    shell.showNotice(res.message, res.ok ? {
      label: "Undo",
      onAction: async () => {
        const back = await api.restoreItems({ ids, collision: "keepBoth" });
        shell.showNotice(back.message);
        invalidate();
      },
    } : undefined);
    setSelected(new Set());
    invalidate();
  };
  const selectItem = (item: Item, e: { metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean }) => {
    if (e.shiftKey && anchor.current != null) {
      const ids = items.map((i) => i.id);
      const a = ids.indexOf(anchor.current), b = ids.indexOf(item.id);
      if (a >= 0 && b >= 0) setSelected(new Set(ids.slice(Math.min(a, b), Math.max(a, b) + 1)));
    } else if (e.metaKey || e.ctrlKey) {
      setSelected((prev) => { const next = new Set(prev); if (next.has(item.id)) next.delete(item.id); else next.add(item.id); return next; });
      anchor.current = item.id;
    } else {
      setSelected(new Set([item.id])); anchor.current = item.id;
    }
  };

  const create = async () => {
    if (!creating) return;
    const name = creating.value.trim();
    if (!name) { shell.showNotice("Give it a name first."); return; }
    let res = await api.createItem({ parentId, name, kind: creating.kind, collision: "cancel" }).catch((e: Error) => ({ ok: false, conflict: false, message: e.message, item: null }));
    if (res.conflict) {
      const choice = await shell.askCollision(res.message);
      if (choice === "cancel") return;
      res = await api.createItem({ parentId, name, kind: creating.kind, collision: choice });
    }
    shell.showNotice(res.message);
    if (res.ok) { setCreating(null); invalidate(); }
  };
  const rename = async () => {
    if (!renaming) return;
    const name = renaming.value.trim();
    if (!name) { shell.showNotice("The name cannot be empty."); return; }
    let res = await api.renameItem({ id: renaming.id, name, collision: "cancel" }).catch((e: Error) => ({ ok: false, conflict: false, message: e.message, item: null }));
    if (res.conflict) {
      const choice = await shell.askCollision(res.message);
      if (choice === "cancel") return;
      res = await api.renameItem({ id: renaming.id, name, collision: choice });
    }
    shell.showNotice(res.message);
    if (res.ok) { setRenaming(null); invalidate(); }
  };
  const paste = async (dest: number | null) => {
    const clip = shell.clipboard;
    if (!clip) return;
    let res = await api.copyMoveItems({ ids: clip.ids, destParentId: dest, move: clip.mode === "cut", collision: "cancel" })
      .catch((e: Error) => ({ ok: false, conflict: false, message: e.message, conflicts: [] as string[], done: 0 }));
    if (res.conflict) {
      const choice = await shell.askCollision(res.message);
      if (choice === "cancel") return;
      res = await api.copyMoveItems({ ids: clip.ids, destParentId: dest, move: clip.mode === "cut", collision: choice });
    }
    shell.showNotice(res.message);
    if (res.ok && clip.mode === "cut") shell.setClipboard(null);
    invalidate();
  };
  const copySelection = (mode: "copy" | "cut") => {
    const chosen = items.filter((i) => selected.has(i.id));
    if (!chosen.length) return;
    shell.setClipboard({ ids: chosen.map((i) => i.id), names: chosen.map((i) => i.name), mode });
    shell.showNotice(`${mode === "copy" ? "Copied" : "Cut"} ${chosen.length} item${chosen.length > 1 ? "s" : ""}. Paste in any folder.`);
  };

  const uploadOne = async (file: File, destParent: number | null, relLabel: string) => {
    const job: UploadJob = { name: relLabel, pct: 0, status: "Checking…" };
    setJobs((j) => [...j, job]);
    const update = (patch: Partial<UploadJob>) => setJobs((j) => j.map((x) => (x === job ? { ...x, ...patch } : x)));
    try {
      let begin = await api.uploadBegin({ parentId: destParent, name: file.name, mime: file.type, size: file.size, collision: "cancel" });
      if (begin.conflict) {
        const choice = await shell.askCollision(begin.message);
        if (choice === "cancel") { update({ status: "Skipped", pct: 0 }); return; }
        begin = await api.uploadBegin({ parentId: destParent, name: file.name, mime: file.type, size: file.size, collision: choice });
      }
      if (!begin.ok || !begin.uploadId) { update({ status: begin.message }); shell.showNotice(begin.message); return; }
      job.uploadId = begin.uploadId;
      const CHUNK = 512 * 1024;
      const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK));
      for (let seq = 0; seq < totalChunks; seq++) {
        if (job.cancelled) { await api.uploadAbort({ uploadId: begin.uploadId }); update({ status: "Cancelled" }); return; }
        const slice = file.slice(seq * CHUNK, (seq + 1) * CHUNK);
        const buf = new Uint8Array(await slice.arrayBuffer());
        await api.uploadChunk({ uploadId: begin.uploadId, seq, dataBase64: await bytesToBase64(buf) });
        update({ pct: Math.round(((seq + 1) / totalChunks) * 100), status: "Uploading…" });
      }
      const done = await api.uploadComplete({ uploadId: begin.uploadId });
      update({ pct: 100, status: done.ok ? "Done" : done.message });
      shell.showNotice(done.message);
      invalidate();
    } catch (e) {
      update({ status: e instanceof Error ? e.message : "Upload failed." });
    }
  };
  const ensureFolder = async (parent: number | null, name: string): Promise<number | null> => {
    const listing = await api.listItems({ parentId: parent });
    const existing = listing.items.find((i) => i.kind === "folder" && i.name.toLowerCase() === name.toLowerCase());
    if (existing) return existing.id;
    const res = await api.createItem({ parentId: parent, name, kind: "folder", collision: "keepBoth" });
    return res.item?.id ?? null;
  };
  const uploadFiles = async (entries: { file: File; dirs: string[] }[]) => {
    for (const entry of entries) {
      let dest = parentId;
      for (const dir of entry.dirs) dest = await ensureFolder(dest, dir);
      await uploadOne(entry.file, dest, [...entry.dirs, entry.file.name].join("/"));
    }
    invalidate();
  };
  const collectDrop = async (dt: DataTransfer): Promise<{ file: File; dirs: string[] }[]> => {
    const out: { file: File; dirs: string[] }[] = [];
    const walk = async (entry: FileSystemEntry, dirs: string[]): Promise<void> => {
      if (entry.isFile) {
        const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
        out.push({ file, dirs });
      } else if (entry.isDirectory) {
        const reader = (entry as FileSystemDirectoryEntry).createReader();
        const children = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
        for (const child of children) await walk(child, [...dirs, entry.name]);
      }
    };
    const entries = Array.from(dt.items).map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e);
    if (entries.length) { for (const e of entries) await walk(e, []); return out; }
    return Array.from(dt.files).map((file) => ({ file, dirs: [] }));
  };

  const crumbs = list.data?.breadcrumbs ?? [{ id: null, name: "Workspace" }];
  const usage = list.data?.usageBytes ?? 0;
  const quota = list.data?.quotaBytes ?? 1;
  const selectedItems = items.filter((i) => selected.has(i.id));
  const sortBtn = (key: typeof sortKey, label: string) => (
    <button type="button" className="btn btn-ghost px-2" aria-label={`Sort by ${label}`}
      onClick={() => { if (sortKey === key) setSortDir((d) => (d === 1 ? -1 : 1)); else { setSortKey(key); setSortDir(1); } }}>
      {label}{sortKey === key ? (sortDir === 1 ? " ↑" : " ↓") : ""}
    </button>
  );
  const itemMenu = (item: Item, x: number, y: number) => shell.openMenu(x, y, [
    { label: item.kind === "folder" ? "Open folder" : isEditable(item) ? "Open in Editor" : "Preview", action: () => openItem(item) },
    ...(item.kind === "file" ? [
      { label: "Open with Preview", action: () => shell.openApp("preview", { fileId: item.id, fileName: item.name }) },
      ...(isEditable(item) ? [{ label: "Open with Editor", action: () => shell.openApp("editor", { fileId: item.id, fileName: item.name }) }] : []),
      { label: "Download", action: () => void shell.downloadItem(item) },
    ] : []),
    { label: "Export ZIP", action: () => void shell.exportZip([item.id], `"${item.name}"`) },
    { label: "Rename", action: () => setRenaming({ id: item.id, value: item.name }) },
    { label: "Copy", action: () => { setSelected(new Set([item.id])); shell.setClipboard({ ids: [item.id], names: [item.name], mode: "copy" }); } },
    { label: "Cut", action: () => { setSelected(new Set([item.id])); shell.setClipboard({ ids: [item.id], names: [item.name], mode: "cut" }); } },
    { label: "Paste here", disabled: !shell.clipboard || item.kind !== "folder", action: () => paste(item.id) },
    { label: "Copy path", action: () => { navigator.clipboard?.writeText(item.path).catch(() => {}); shell.showNotice(`Path copied: ${item.path}`); } },
    { label: "Details", action: () => setDetails(item) },
    { label: "Move to Trash", action: () => void trashSelection([item.id]) },
  ]);

  return (
    <div className="relative flex h-full flex-col"
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDropActive(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDropActive(false); }}
      onDrop={async (e) => {
        e.preventDefault(); setDropActive(false);
        const entries = await collectDrop(e.dataTransfer);
        if (entries.length) uploadFiles(entries);
        else shell.showNotice("Nothing to upload there. Drop files, or a folder and its structure comes with it.");
      }}>
      {/* toolbar */}
      <div className="flex items-center gap-1 border-b border-[var(--border)] px-2 py-1.5">
        <button type="button" className="icon-btn" aria-label="Back" disabled={histIdx === 0} onClick={() => goHistory(-1)}>‹</button>
        <button type="button" className="icon-btn" aria-label="Forward" disabled={histIdx >= history.length - 1} onClick={() => goHistory(1)}>›</button>
        <div className="seg flex-none" role="group" aria-label="Files location">
          <button type="button" aria-pressed={location === "workspace"} onClick={() => setLocation("workspace")}>Workspace</button>
          <button type="button" aria-pressed={location === "recent"} onClick={() => { setLocation("recent"); setSelected(new Set()); }}>Recent</button>
        </div>
        <nav aria-label="Breadcrumb" className="scroll-thin flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto whitespace-nowrap">
          {crumbs.map((crumb, i) => (
            <span key={`${crumb.id}-${i}`} className="flex items-center gap-0.5">
              {i > 0 && <span aria-hidden="true" className="text-[var(--dim)]">/</span>}
              <button type="button" className={`rounded-md px-2 py-1.5 text-sm font-semibold ${i === crumbs.length - 1 ? "" : "text-[var(--dim)]"}`}
                aria-label={`Go to ${crumb.name}`}
                onClick={() => navigate(crumb.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  const ids = e.dataTransfer.getData("application/x-muse-items");
                  if (ids) { e.preventDefault(); e.stopPropagation(); shell.setClipboard({ ids: JSON.parse(ids) as number[], names: [], mode: e.altKey ? "copy" : "cut" }); window.setTimeout(() => paste(crumb.id), 0); }
                }}>
                {crumb.name}
              </button>
            </span>
          ))}
        </nav>
        <button type="button" className="icon-btn" aria-label={searchOpen ? "Close search" : "Search this folder"}
          onClick={() => { setSearchOpen((o) => !o); setQuery(""); }}>⌕</button>
        <button type="button" className="icon-btn" aria-label={view === "grid" ? "List view" : "Grid view"}
          onClick={() => setView(view === "grid" ? "list" : "grid")}>{view === "grid" ? "☰" : "▦"}</button>
        <button type="button" className="btn btn-primary px-3" aria-label="Upload files" onClick={() => fileInput.current?.click()}>Upload</button>
        <input ref={fileInput} type="file" multiple className="hidden" aria-label="Choose files to upload"
          onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ""; uploadFiles(files.map((file) => ({ file, dirs: [] }))); }} />
      </div>
      {searchOpen && (
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-3 py-2">
          <label className="sr-only" htmlFor="files-search">Search by name</label>
          <input {...FIELDS.searchItems.query} id="files-search" autoFocus className="field min-w-0 flex-1" placeholder="Search by name…"
            value={query} onChange={(e) => setQuery(e.target.value)} />
          <button type="button" className="btn" aria-pressed={recursive} onClick={() => setRecursive((r) => !r)}>
            {recursive ? "✓ " : ""}Include subfolders
          </button>
          <span className="text-xs text-[var(--dim)]">{searching ? `Searching ${recursive ? "this folder and below" : "this folder only"}` : "Type to search this folder"}</span>
        </div>
      )}
      {/* actions row */}
      <div className="flex flex-wrap items-center gap-1 border-b border-[var(--border)] px-2 py-1">
        <button type="button" className="btn btn-ghost px-2" onClick={() => setCreating({ kind: "folder", value: "" })}>New folder</button>
        <button type="button" className="btn btn-ghost px-2" onClick={() => setCreating({ kind: "file", value: "" })}>New file</button>
        {selectedItems.length > 0 && <>
          <button type="button" className="btn btn-ghost px-2" onClick={() => copySelection("copy")}>Copy</button>
          <button type="button" className="btn btn-ghost px-2" onClick={() => copySelection("cut")}>Cut</button>
          {selectedItems.length === 1 && selectedItems[0]?.kind === "file" &&
            <button type="button" className="btn btn-ghost px-2"
              onClick={() => { const it = selectedItems[0]; if (it) void shell.downloadItem(it); }}>Download</button>}
          <button type="button" className="btn btn-ghost px-2"
            onClick={() => void shell.exportZip(selectedItems.map((i) => i.id), `${selectedItems.length} selected item${selectedItems.length > 1 ? "s" : ""}`)}>Export ZIP</button>
          <button type="button" className="btn btn-ghost px-2"
            onClick={() => void trashSelection(selectedItems.map((i) => i.id))}>Move to Trash</button>
          {selectedItems.length === 1 && <button type="button" className="btn btn-ghost px-2"
            onClick={() => { const it = selectedItems[0]; if (it) setRenaming({ id: it.id, value: it.name }); }}>Rename</button>}
        </>}
        {shell.clipboard && <button type="button" className="btn btn-ghost px-2" onClick={() => paste(parentId)}>
          Paste {shell.clipboard.names.length ? `(${shell.clipboard.names.join(", ")})` : ""}</button>}
        <span className="flex-1" />
        <span className="hidden items-center sm:flex">{sortBtn("name", "Name")}{sortBtn("size", "Size")}{sortBtn("type", "Type")}{sortBtn("modified", "Modified")}</span>
        <button type="button" className="btn btn-ghost px-2" aria-pressed={foldersFirst} onClick={() => setFoldersFirst((f) => !f)}>
          {foldersFirst ? "✓ " : ""}Folders first</button>
      </div>
      {creating && (
        <form className="flex items-center gap-2 border-b border-[var(--border)] px-3 py-2"
          onSubmit={(e) => { e.preventDefault(); create(); }}>
          <label className="text-sm font-semibold" htmlFor="create-name">New {creating.kind} name</label>
          <input {...FIELDS.createItem.name} id="create-name" autoFocus className="field min-w-0 flex-1" value={creating.value}
            onChange={(e) => setCreating({ ...creating, value: e.target.value })} />
          <button type="submit" className="btn btn-primary">Create</button>
          <button type="button" className="btn" onClick={() => setCreating(null)}>Cancel</button>
        </form>
      )}
      {jobs.length > 0 && (
        <div className="border-b border-[var(--border)] px-3 py-2" aria-label="Upload progress">
          {jobs.map((job, i) => (
            <div key={`${job.name}-${i}`} className="flex items-center gap-2 py-0.5 text-sm">
              <span className="min-w-0 flex-1 truncate font-medium">{job.name}</span>
              <span className="h-2 w-24 overflow-hidden rounded-full bg-[var(--chip)]">
                <span className="block h-full" style={{ width: `${job.pct}%`, background: "var(--accent)" }} />
              </span>
              <span className="tnum w-10 text-right text-xs text-[var(--dim)]">{job.pct}%</span>
              <span className="max-w-[40%] truncate text-xs text-[var(--dim)]">{job.status}</span>
              {job.status === "Uploading…" && <button type="button" className="btn btn-ghost px-2" aria-label={`Cancel upload of ${job.name}`}
                onClick={() => { job.cancelled = true; }}>Cancel</button>}
            </div>
          ))}
          <button type="button" className="btn btn-ghost px-2 text-xs" onClick={() => setJobs((j) => j.filter((x) => x.status === "Uploading…" || x.status === "Checking…"))}>
            Clear finished</button>
        </div>
      )}
      {/* content */}
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-3" tabIndex={0} role="listbox" aria-label="Files"
        aria-multiselectable="true"
        onClick={(e) => { if (e.target === e.currentTarget) setSelected(new Set()); }}
        onContextMenu={(e) => {
          if ((e.target as HTMLElement).closest("[data-item]")) return;
          e.preventDefault();
          shell.openMenu(e.clientX, e.clientY, [
            { label: "New folder", action: () => setCreating({ kind: "folder", value: "" }) },
            { label: "New file", action: () => setCreating({ kind: "file", value: "" }) },
            { label: "Upload files…", action: () => fileInput.current?.click() },
            { label: "Paste", disabled: !shell.clipboard, action: () => paste(parentId) },
            { label: "Export workspace ZIP", action: () => void shell.exportZip(null, "the whole workspace") },
            { label: "Open Trash", action: () => shell.openApp("trash") },
            { label: "Refresh", action: invalidate },
          ]);
        }}
        onKeyDown={(e) => {
          const ids = items.map((i) => i.id);
          const current = anchor.current != null ? ids.indexOf(anchor.current) : -1;
          if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a") { e.preventDefault(); setSelected(new Set(ids)); }
          else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "c") copySelection("copy");
          else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "x") copySelection("cut");
          else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "v") paste(parentId);
          else if (e.key === "ArrowDown" || e.key === "ArrowRight") {
            e.preventDefault(); const next = items[Math.min(ids.length - 1, current + 1)];
            if (next) { setSelected(new Set([next.id])); anchor.current = next.id; }
          } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
            e.preventDefault(); const next = items[Math.max(0, current - 1)];
            if (next) { setSelected(new Set([next.id])); anchor.current = next.id; }
          } else if (e.key === "Enter") {
            const it = items.find((i) => i.id === anchor.current); if (it) openItem(it);
          } else if (e.key === "Delete" || e.key === "Backspace") {
            if (selected.size) { e.preventDefault(); void trashSelection([...selected]); }
          } else if (e.key === "F2") {
            const it = items.find((i) => i.id === anchor.current);
            if (it) { e.preventDefault(); setRenaming({ id: it.id, value: it.name }); }
          }
        }}>
        {(list.isPending && !searching && location === "workspace") || (searching && search.isPending) || (location === "recent" && recent.isPending) ? (
          <p className="py-10 text-center text-sm text-[var(--dim)]">Loading…</p>
        ) : list.error && !searching ? (
          <div className="py-10 text-center"><p className="font-semibold">This folder could not load.</p>
            <button type="button" className="btn mt-3" onClick={() => list.refetch()}>Try again</button></div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center py-12 text-center">
            <FoxMark size={64} opacity={0.65} />
            <p className="mt-3 font-semibold">{searching ? `No matches for “${query}”` : location === "recent" ? "Nothing recent yet" : "This folder is empty"}</p>
            <p className="mt-1 max-w-sm text-sm text-[var(--dim)]">
              {searching ? "Try another name, or include subfolders."
                : location === "recent" ? "Recently modified files will gather here. Trashed items never appear in Recent."
                : "Drop files or a whole folder here, tap Upload, or create a folder. Almost any format is welcome up to 256 MiB — executables, scripts, and keys are refused."}
            </p>
          </div>
        ) : view === "grid" ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-1">
            {items.map((item) => (
              <div key={item.id} data-item role="option" aria-selected={selected.has(item.id)} tabIndex={-1}
                className={`file-tile ${selected.has(item.id) ? "selected" : ""}`}
                draggable
                onDragStart={(e) => {
                  const ids = selected.has(item.id) ? [...selected] : [item.id];
                  e.dataTransfer.setData("application/x-muse-items", JSON.stringify(ids));
                }}
                onDragOver={(e) => { if (item.kind === "folder") e.preventDefault(); }}
                onDrop={(e) => {
                  const ids = e.dataTransfer.getData("application/x-muse-items");
                  if (ids && item.kind === "folder") {
                    e.preventDefault(); e.stopPropagation();
                    shell.setClipboard({ ids: JSON.parse(ids) as number[], names: [], mode: e.altKey ? "copy" : "cut" });
                    window.setTimeout(() => paste(item.id), 0);
                  }
                }}
                onClick={(e) => selectItem(item, e)}
                onDoubleClick={() => openItem(item)}
                onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setSelected(new Set([item.id])); itemMenu(item, e.clientX, e.clientY); }}>
                {item.thumbUrl
                  ? <img src={item.thumbUrl} alt="" loading="lazy" className="h-12 w-12 rounded-lg object-cover" />
                  : <FileGlyph item={item} />}
                {renaming?.id === item.id ? (
                  <form onSubmit={(e) => { e.preventDefault(); rename(); }} onClick={(e) => e.stopPropagation()}>
                    <label className="sr-only" htmlFor={`rename-${item.id}`}>Rename {item.name}</label>
                    <input {...FIELDS.renameItem.name} id={`rename-${item.id}`} autoFocus className="field w-full text-center" value={renaming.value}
                      onChange={(e) => setRenaming({ id: item.id, value: e.target.value })}
                      onKeyDown={(e) => { if (e.key === "Escape") setRenaming(null); }} />
                  </form>
                ) : (
                  <span className="w-full break-words text-sm font-semibold leading-tight">{item.name}</span>
                )}
                <span className="tnum text-xs text-[var(--dim)]">{item.kind === "folder" ? "Folder" : fmtBytes(item.size)}</span>
                {searching && <span className="mono w-full truncate text-[11px] text-[var(--dim)]">{item.path}</span>}
              </div>
            ))}
          </div>
        ) : (
          <div>
            <div className="flex items-center gap-2 px-2 py-1 text-xs font-bold uppercase tracking-wide text-[var(--dim)]">
              <span className="w-9" /><span className="flex-1">{sortBtn("name", "Name")}</span>
              <span className="hidden w-28 sm:block">{sortBtn("type", "Type")}</span>
              <span className="w-20 text-right">{sortBtn("size", "Size")}</span>
              <span className="hidden w-36 md:block">{sortBtn("modified", "Modified")}</span>
            </div>
            {items.map((item) => (
              <div key={item.id} data-item role="option" aria-selected={selected.has(item.id)}
                className={`file-row ${selected.has(item.id) ? "selected" : ""}`}
                draggable
                onDragStart={(e) => {
                  const ids = selected.has(item.id) ? [...selected] : [item.id];
                  e.dataTransfer.setData("application/x-muse-items", JSON.stringify(ids));
                }}
                onDragOver={(e) => { if (item.kind === "folder") e.preventDefault(); }}
                onDrop={(e) => {
                  const ids = e.dataTransfer.getData("application/x-muse-items");
                  if (ids && item.kind === "folder") {
                    e.preventDefault(); e.stopPropagation();
                    shell.setClipboard({ ids: JSON.parse(ids) as number[], names: [], mode: e.altKey ? "copy" : "cut" });
                    window.setTimeout(() => paste(item.id), 0);
                  }
                }}
                onClick={(e) => selectItem(item, e)}
                onDoubleClick={() => openItem(item)}
                onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setSelected(new Set([item.id])); itemMenu(item, e.clientX, e.clientY); }}>
                <FileGlyph item={item} size={34} />
                {renaming?.id === item.id ? (
                  <form className="flex-1" onSubmit={(e) => { e.preventDefault(); rename(); }} onClick={(e) => e.stopPropagation()}>
                    <label className="sr-only" htmlFor={`rename-${item.id}`}>Rename {item.name}</label>
                    <input {...FIELDS.renameItem.name} id={`rename-${item.id}`} autoFocus className="field w-full" value={renaming.value}
                      onChange={(e) => setRenaming({ id: item.id, value: e.target.value })}
                      onKeyDown={(e) => { if (e.key === "Escape") setRenaming(null); }} />
                  </form>
                ) : <span className="min-w-0 flex-1 truncate font-semibold">{item.name}</span>}
                <span className="hidden w-28 text-sm text-[var(--dim)] sm:block">{kindLabel(item)}</span>
                <span className="tnum w-20 text-right text-sm text-[var(--dim)]">{item.kind === "folder" ? "—" : fmtBytes(item.size)}</span>
                <span className="tnum hidden w-36 text-sm text-[var(--dim)] md:block">
                  {new Date(item.updatedAt).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
              </div>
            ))}
          </div>
        )}
        {searching && search.data?.capped && <p className="py-3 text-center text-sm text-[var(--dim)]">Showing the first 200 matches — refine your search.</p>}
      </div>
      {/* status bar */}
      <footer className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--border)] px-3 py-2 text-xs text-[var(--dim)]">
        <span>{items.length} item{items.length === 1 ? "" : "s"}</span>
        {selectedItems.length > 0 && <span>{selectedItems.length} selected · {fmtBytes(selectedItems.reduce((s, i) => s + i.size, 0))}</span>}
        <span className="flex-1" />
        <span className="tnum font-semibold" style={{ color: usage / quota >= 0.9 ? "#dc2626" : undefined }}>
          {fmtBytes(usage)} of {fmtBytes(quota)} used ({((usage / quota) * 100).toFixed(1)}%)
        </span>
        <span className="h-2 w-28 overflow-hidden rounded-full bg-[var(--chip)]" aria-hidden="true">
          <span className="block h-full" style={{ width: `${Math.min(100, (usage / quota) * 100)}%`, background: usage / quota >= 0.9 ? "#dc2626" : usage / quota >= 0.7 ? "#ea580c" : "var(--accent)" }} />
        </span>
      </footer>
      {dropActive && (
        <div className="pointer-events-none absolute inset-3 z-30 flex items-center justify-center rounded-2xl border-2 border-dashed text-center"
          style={{ borderColor: "var(--accent)", background: "color-mix(in srgb, var(--surface) 82%, transparent)" }}>
          <p className="px-6 font-bold">Drop to upload into {crumbs[crumbs.length - 1]?.name ?? "Workspace"}<br />
            <span className="text-sm font-medium text-[var(--dim)]">{fmtBytes(quota - usage)} of quota free · folders keep their structure · 256 MiB per file</span></p>
        </div>
      )}
      {details && (
        <div className="absolute inset-0 z-40 flex items-end justify-center bg-[#160b24]/45 p-3 sm:items-center" role="dialog" aria-label={`Details for ${details.name}`}
          onClick={() => setDetails(null)}>
          <div className="os-window w-full max-w-sm p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start gap-3"><FileGlyph item={details} size={52} />
              <div className="min-w-0"><h3 className="break-words font-bold">{details.name}</h3>
              <p className="text-sm text-[var(--dim)]">{kindLabel(details)}</p></div></div>
            <dl className="mt-4 space-y-1.5 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-[var(--dim)]">Size</dt><dd className="tnum font-semibold">{details.kind === "folder" ? "—" : `${fmtBytes(details.size)} (${details.size.toLocaleString()} bytes)`}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-[var(--dim)]">Path</dt><dd className="mono break-all text-right">{details.path}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-[var(--dim)]">Version</dt><dd className="tnum">{details.version}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-[var(--dim)]">Created</dt><dd className="tnum">{new Date(details.createdAt).toLocaleString()}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-[var(--dim)]">Modified</dt><dd className="tnum">{new Date(details.updatedAt).toLocaleString()}</dd></div>
            </dl>
            <div className="mt-4 flex gap-2">
              <button type="button" className="btn flex-1 justify-center" onClick={() => { navigator.clipboard?.writeText(details.path).catch(() => {}); shell.showNotice(`Path copied: ${details.path}`); }}>Copy path</button>
              <button type="button" autoFocus className="btn btn-primary flex-1 justify-center" onClick={() => setDetails(null)}>Done</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------- Preview ----------------
function renderInline(text: string, keyBase: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\)|!\[[^\]]*\]\([^)]+\))/g;
  let last = 0, key = 0;
  for (const match of text.matchAll(pattern)) {
    const at = match.index ?? 0;
    if (at > last) nodes.push(text.slice(last, at));
    const token = match[0];
    if (token.startsWith("![")) {
      const alt = token.slice(2, token.indexOf("]"));
      nodes.push(<span key={`${keyBase}-${key++}`} className="rounded bg-[var(--chip)] px-1.5 py-0.5 text-xs font-semibold">[image: {alt || "no alt text"} — not loaded]</span>);
    } else if (token.startsWith("[")) {
      const label = token.slice(1, token.indexOf("]"));
      const href = token.slice(token.indexOf("(") + 1, -1).trim();
      if (/^https?:\/\//i.test(href)) {
        nodes.push(<a key={`${keyBase}-${key++}`} href={href} target="_blank" rel="noreferrer" className="font-semibold underline">{label}</a>);
      } else nodes.push(label);
    } else if (token.startsWith("**")) {
      nodes.push(<strong key={`${keyBase}-${key++}`}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("*")) {
      nodes.push(<em key={`${keyBase}-${key++}`}>{token.slice(1, -1)}</em>);
    } else {
      nodes.push(<code key={`${keyBase}-${key++}`} className="mono rounded bg-[var(--chip)] px-1">{token.slice(1, -1)}</code>);
    }
    last = at + token.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}
function MarkdownView({ text }: { text: string }) {
  const lines = text.split("\n");
  const blocks: ReactNode[] = [];
  let i = 0, key = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    if (line.startsWith("```")) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !(lines[i] ?? "").startsWith("```")) { code.push(lines[i] ?? ""); i++; }
      i++;
      blocks.push(<pre key={key++} className="mono scroll-thin overflow-x-auto rounded-xl bg-[var(--surface2)] p-3 text-sm">{code.join("\n")}</pre>);
    } else if (/^#{1,6}\s/.test(line)) {
      const level = line.match(/^#+/)?.[0].length ?? 1;
      const content = line.replace(/^#{1,6}\s+/, "");
      const cls = level === 1 ? "text-2xl font-extrabold" : level === 2 ? "text-xl font-bold" : "text-lg font-bold";
      blocks.push(<p key={key++} className={cls}>{renderInline(content, `h${key}`)}</p>);
      i++;
    } else if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i] ?? "")) {
        items.push((lines[i] ?? "").replace(/^\s*[-*+]\s+/, "")); i++;
      }
      blocks.push(<ul key={key++} className="list-disc space-y-1 pl-6">{items.map((item, j) => <li key={j}>{renderInline(item, `li${key}-${j}`)}</li>)}</ul>);
    } else if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i] ?? "")) {
        items.push((lines[i] ?? "").replace(/^\s*\d+[.)]\s+/, "")); i++;
      }
      blocks.push(<ol key={key++} className="list-decimal space-y-1 pl-6">{items.map((item, j) => <li key={j}>{renderInline(item, `ol${key}-${j}`)}</li>)}</ol>);
    } else if (line.startsWith("> ")) {
      blocks.push(<blockquote key={key++} className="border-l-4 border-[var(--border)] pl-3 italic text-[var(--dim)]">{renderInline(line.slice(2), `q${key}`)}</blockquote>);
      i++;
    } else if (/^(---+|\*\*\*+)$/.test(line.trim())) {
      blocks.push(<hr key={key++} className="border-[var(--border)]" />);
      i++;
    } else if (line.trim() === "") {
      i++;
    } else {
      const para: string[] = [line];
      i++;
      while (i < lines.length && (lines[i] ?? "").trim() !== "" && !/^(#{1,6}\s|\s*[-*+]\s+|```|> )/.test(lines[i] ?? "")) {
        para.push(lines[i] ?? ""); i++;
      }
      blocks.push(<p key={key++} className="leading-relaxed">{renderInline(para.join(" "), `p${key}`)}</p>);
    }
  }
  return <div className="space-y-3">{blocks.length ? blocks : <p className="text-[var(--dim)]">(empty file)</p>}</div>;
}
function MediaPlayer({ kind, url, name, shell, itemId }: {
  kind: "video" | "audio"; url: string; name: string; shell: Shell; itemId: number;
}) {
  const mediaRef = useRef<HTMLMediaElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);
  const fmt = (sec: number) => Number.isFinite(sec) ? `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}` : "0:00";
  if (failed) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
        <p className="font-bold">This {kind} can't play in this browser</p>
        <p className="mt-1 max-w-sm text-sm text-[var(--dim)]">
          The codec or container isn't supported here — that's the browser, not your file.
          Download it to play it in an app that handles it.
        </p>
        <button type="button" className="btn btn-primary mt-4" onClick={() => void shell.downloadItem({ id: itemId, name })}>
          Download {name}
        </button>
      </div>
    );
  }
  const mediaProps = {
    src: url,
    preload: "metadata" as const,
    onTimeUpdate: () => setTime(mediaRef.current?.currentTime ?? 0),
    onLoadedMetadata: () => setDuration(mediaRef.current?.duration ?? 0),
    onPlay: () => setPlaying(true),
    onPause: () => setPlaying(false),
    onEnded: () => setPlaying(false),
    onError: () => setFailed(true),
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 items-center justify-center bg-[#160b24] p-3">
        {kind === "video"
          ? <video ref={(el) => { mediaRef.current = el; }} {...mediaProps} playsInline
              aria-label={`Video ${name}`} className="max-h-full max-w-full rounded-lg" />
          : <div className="text-center">
              <AppIcon appId="ghostvoice" size={72} />
              <p className="mt-2 font-semibold text-[#fff7ea]">{name}</p>
              <audio ref={(el) => { mediaRef.current = el; }} {...mediaProps} aria-label={`Audio ${name}`} />
            </div>}
      </div>
      <div className="flex items-center gap-2 border-t border-[var(--border)] px-3 py-2">
        <button type="button" className="btn btn-primary px-4" aria-label={playing ? `Pause ${name}` : `Play ${name}`}
          onClick={() => { if (playing) mediaRef.current?.pause(); else void mediaRef.current?.play(); }}>
          {playing ? "Pause" : "Play"}
        </button>
        <span className="tnum text-sm text-[var(--dim)]">{fmt(time)} / {fmt(duration)}</span>
        <input type="range" className="min-w-0 flex-1" min={0} max={duration || 0} step={0.1} value={time}
          aria-label={`Seek in ${name}`}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (mediaRef.current) mediaRef.current.currentTime = next;
            setTime(next);
          }} />
        <button type="button" className="btn" aria-label={`Download ${name}`}
          onClick={() => void shell.downloadItem({ id: itemId, name })}>Download</button>
      </div>
    </div>
  );
}
function ZipListing({ url, name }: { url: string; name: string }) {
  const [state, setState] = useState<{ entries: { name: string; size: number; compressed: number }[]; total: number; error: string } | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(url);
        if (!response.ok) throw new Error("fetch failed");
        const buf = new Uint8Array(await response.arrayBuffer());
        const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
        // Find End Of Central Directory, then walk central directory metadata only.
        let eocd = -1;
        for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) {
          if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
        }
        if (eocd < 0) throw new Error("not a zip");
        const total = view.getUint16(eocd + 10, true);
        let offset = view.getUint32(eocd + 16, true);
        const entries: { name: string; size: number; compressed: number }[] = [];
        const decoder = new TextDecoder();
        while (offset + 46 <= buf.length && view.getUint32(offset, true) === 0x02014b50 && entries.length < 500) {
          const compressed = view.getUint32(offset + 20, true);
          const size = view.getUint32(offset + 24, true);
          const nameLen = view.getUint16(offset + 28, true);
          const extraLen = view.getUint16(offset + 30, true);
          const commentLen = view.getUint16(offset + 32, true);
          const entryName = decoder.decode(buf.slice(offset + 46, offset + 46 + nameLen));
          entries.push({ name: entryName, size, compressed });
          offset += 46 + nameLen + extraLen + commentLen;
        }
        if (!cancelled) setState({ entries, total, error: "" });
      } catch {
        if (!cancelled) setState({ entries: [], total: 0, error: "This archive's contents could not be listed. It may not be a ZIP file, or it uses ZIP64. Download it to inspect it — nothing was extracted." });
      }
    })();
    return () => { cancelled = true; };
  }, [url]);
  if (!state) return <p className="p-8 text-center text-sm text-[var(--dim)]">Reading archive metadata…</p>;
  if (state.error) return <div className="p-8 text-center"><p className="font-semibold">{name}</p>
    <p className="mx-auto mt-1 max-w-md text-sm text-[var(--dim)]">{state.error}</p></div>;
  const expanded = state.entries.reduce((s, e) => s + e.size, 0);
  return (
    <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-4">
      <p className="tnum text-sm font-semibold">
        {state.total.toLocaleString()} entr{state.total === 1 ? "y" : "ies"} · {fmtBytes(expanded)} expanded
        {state.total > state.entries.length ? ` · showing first ${state.entries.length}` : ""}
      </p>
      <p className="text-xs text-[var(--dim)]">Metadata only — nothing is extracted, ever.</p>
      <ul className="mt-2 divide-y divide-[var(--border)]">
        {state.entries.map((entry, i) => (
          <li key={`${entry.name}-${i}`} className="flex items-center gap-2 py-1.5 text-sm">
            <span className="mono min-w-0 flex-1 truncate">{entry.name}</span>
            <span className="tnum text-[var(--dim)]">{entry.name.endsWith("/") ? "folder" : fmtBytes(entry.size)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
function PreviewApp({ shell, fileId }: { shell: Shell; fileId?: number }) {
  const [zoom, setZoom] = useState<"fit" | number>("fit");
  const [find, setFind] = useState("");
  const [wrap, setWrap] = useState(true);
  const [mdSource, setMdSource] = useState(false);
  const [imgSize, setImgSize] = useState("");
  const preview = useQuery({
    queryKey: ["preview", fileId], enabled: fileId != null,
    queryFn: () => api.getPreview({ id: fileId as number }),
  });
  if (fileId == null) {
    return <div className="flex h-full flex-col items-center justify-center p-6 text-center">
      <AppIcon appId="preview" size={64} />
      <p className="mt-3 font-bold">Nothing to preview yet</p>
      <p className="mt-1 max-w-xs text-sm text-[var(--dim)]">Open a file in Files and it lands here — images, PDFs, and text.</p>
      <button type="button" className="btn btn-primary mt-4" onClick={() => shell.openApp("files")}>Open Files</button>
    </div>;
  }
  if (preview.isPending) return <p className="p-8 text-center text-sm text-[var(--dim)]">Loading preview…</p>;
  if (preview.error || !preview.data) {
    return <div className="p-8 text-center"><p className="font-semibold">This preview could not load.</p>
      <button type="button" className="btn mt-3" onClick={() => preview.refetch()}>Try again</button></div>;
  }
  const { item, previewKind, url, text, note, editable } = preview.data;
  const matches = find && text ? text.toLowerCase().split(find.toLowerCase()).length - 1 : 0;
  const highlighted = () => {
    if (!text) return null;
    if (!find) return text;
    const parts: ReactNode[] = [];
    const lower = text.toLowerCase(), needle = find.toLowerCase();
    let i = 0, key = 0;
    while (i < text.length) {
      const at = lower.indexOf(needle, i);
      if (at < 0) { parts.push(text.slice(i)); break; }
      if (at > i) parts.push(text.slice(i, at));
      parts.push(<mark key={key++}>{text.slice(at, at + needle.length)}</mark>);
      i = at + needle.length;
    }
    return parts;
  };
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--border)] px-3 py-2 text-sm">
        <span className="min-w-0 flex-1 truncate font-bold">{item.name}</span>
        <span className="text-[var(--dim)]">{kindLabel(item)}</span>
        <span className="tnum text-[var(--dim)]">{fmtBytes(item.size)}</span>
        {imgSize && <span className="tnum text-[var(--dim)]">{imgSize}</span>}
        <span className="mono hidden max-w-full truncate text-xs text-[var(--dim)] md:block">{item.path}</span>
        {item.trashedAt && <span className="rounded-full bg-[var(--chip)] px-2 py-0.5 text-xs font-bold">In Trash</span>}
        {editable && (
          <button type="button" className="btn px-2" aria-label={`Open ${item.name} in Editor`}
            onClick={() => shell.openApp("editor", { fileId: item.id, fileName: item.name })}>Open in Editor</button>
        )}
        <button type="button" className="btn px-2" aria-label={`Download ${item.name}`}
          onClick={() => void shell.downloadItem(item)}>Download</button>
      </div>
      {previewKind === "image" && url && (
        <>
          <div className="flex items-center gap-1 border-b border-[var(--border)] px-2 py-1">
            <button type="button" className="btn btn-ghost px-2" aria-pressed={zoom === "fit"} onClick={() => setZoom("fit")}>Fit</button>
            <button type="button" className="btn btn-ghost px-2" aria-pressed={zoom === 1} onClick={() => setZoom(1)}>Actual size</button>
            <button type="button" className="icon-btn" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.1, (z === "fit" ? 1 : z) / 1.25))}>−</button>
            <span className="tnum w-14 text-center text-sm">{zoom === "fit" ? "Fit" : `${Math.round(zoom * 100)}%`}</span>
            <button type="button" className="icon-btn" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(8, (z === "fit" ? 1 : z) * 1.25))}>+</button>
          </div>
          <div className="scroll-thin min-h-0 flex-1 overflow-auto bg-[var(--surface2)] p-3">
            <img src={url} alt={item.name}
              onLoad={(e) => setImgSize(`${e.currentTarget.naturalWidth} × ${e.currentTarget.naturalHeight} px`)}
              style={zoom === "fit"
                ? { maxWidth: "100%", maxHeight: "100%", margin: "0 auto", display: "block", objectFit: "contain" }
                : { width: `${zoom * 100}%`, maxWidth: "none", display: "block", margin: "0 auto" }} />
          </div>
        </>
      )}
      {previewKind === "pdf" && url && (
        <div className="min-h-0 flex-1">
          <PdfViewer src={url} ariaLabel={`PDF preview of ${item.name}`} className="h-full w-full" />
        </div>
      )}
      {previewKind === "text" && text != null && (
        <>
          <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-3 py-2">
            <label className="sr-only" htmlFor="preview-find">Find in text</label>
            <input id="preview-find" className="field min-w-0 flex-1" placeholder="Find in text…" value={find}
              onChange={(e) => setFind(e.target.value)} />
            {find && <span className="tnum text-sm text-[var(--dim)]">{matches} match{matches === 1 ? "" : "es"}</span>}
            <button type="button" className="btn" aria-pressed={wrap} onClick={() => setWrap((w) => !w)}>{wrap ? "✓ " : ""}Wrap</button>
          </div>
          {note && <p className="border-b border-[var(--border)] px-3 py-1.5 text-xs text-[var(--dim)]">{note}</p>}
          <pre className={`scroll-thin mono min-h-0 flex-1 overflow-auto p-4 text-sm leading-relaxed ${wrap ? "whitespace-pre-wrap break-words" : "whitespace-pre"}`}>
            {text.length ? highlighted() : <span className="text-[var(--dim)]">(empty file)</span>}
          </pre>
        </>
      )}
      {previewKind === "markdown" && text != null && (
        <>
          <div className="flex items-center gap-2 border-b border-[var(--border)] px-3 py-2">
            <div className="seg" role="group" aria-label="Markdown view">
              <button type="button" aria-pressed={!mdSource} onClick={() => setMdSource(false)}>Rendered</button>
              <button type="button" aria-pressed={mdSource} onClick={() => setMdSource(true)}>Source</button>
            </div>
            <span className="text-xs text-[var(--dim)]">Raw HTML is never rendered; images show as placeholders.</span>
          </div>
          {mdSource
            ? <pre className="scroll-thin mono min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words p-4 text-sm leading-relaxed">{text || "(empty file)"}</pre>
            : <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-4"><MarkdownView text={text} /></div>}
        </>
      )}
      {(previewKind === "video" || previewKind === "audio") && url && (
        <MediaPlayer kind={previewKind} url={url} name={item.name} shell={shell} itemId={item.id} />
      )}
      {previewKind === "zip" && url && (
        <>
          {note && <p className="border-b border-[var(--border)] px-3 py-1.5 text-xs text-[var(--dim)]">{note}</p>}
          <ZipListing url={url} name={item.name} />
        </>
      )}
      {previewKind === "unsupported" && (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <FileGlyph item={item} size={72} />
          <p className="mt-3 font-bold">{item.name}</p>
          <p className="mt-1 max-w-sm text-sm text-[var(--dim)]">{note}</p>
          <dl className="mt-4 space-y-1 text-left text-sm">
            <div className="flex gap-6"><dt className="w-20 text-[var(--dim)]">Type</dt><dd className="font-semibold">{kindLabel(item)}</dd></div>
            <div className="flex gap-6"><dt className="w-20 text-[var(--dim)]">Size</dt><dd className="tnum font-semibold">{fmtBytes(item.size)} ({item.size.toLocaleString()} bytes)</dd></div>
            <div className="flex gap-6"><dt className="w-20 text-[var(--dim)]">Path</dt><dd className="mono">{item.path}</dd></div>
            <div className="flex gap-6"><dt className="w-20 text-[var(--dim)]">Modified</dt><dd className="tnum">{new Date(item.updatedAt).toLocaleString()}</dd></div>
          </dl>
          <button type="button" className="btn btn-primary mt-4" aria-label={`Download ${item.name}`}
            onClick={() => void shell.downloadItem(item)}>Download</button>
        </div>
      )}
    </div>
  );
}

// ---------------- Settings ----------------
function SettingsApp({ shell, data, settings, patchSettings }: {
  shell: Shell; data: Bootstrap; settings: Settings; patchSettings: (p: Partial<Settings>) => void;
}) {
  const queryClient = useQueryClient();
  const [section, setSection] = useState<"appearance" | "editor" | "terminal" | "storage" | "about" | "audit">("appearance");
  const wallpaperInput = useRef<HTMLInputElement>(null);
  const audit = useQuery({ queryKey: ["audit"], enabled: section === "audit", queryFn: () => api.listAudit({ limit: 60 }) });
  const system = useQuery({ queryKey: ["system"], enabled: section === "storage", queryFn: () => api.getSystemStatus({}) });
  const setWallpaper = useMutation({
    mutationFn: async (file: File) => {
      const buf = new Uint8Array(await file.arrayBuffer());
      return api.setWallpaper({ name: file.name, mime: file.type, dataBase64: await bytesToBase64(buf) });
    },
    onSuccess: (res) => { shell.showNotice(res.message); queryClient.invalidateQueries({ queryKey: ["bootstrap"] }); },
    onError: (e) => shell.showNotice(e instanceof Error ? e.message : "Wallpaper not saved."),
  });
  const usage = data.usageBytes, quota = data.config.quotaBytes;
  const seg = <T extends string>(label: string, value: T, options: { value: T; label: string }[], onPick: (v: T) => void) => (
    <div className="flex flex-wrap items-center justify-between gap-2 py-2">
      <span className="font-semibold">{label}</span>
      <div className="seg" role="group" aria-label={label}>
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onPick(o.value)}>{o.label}</button>
        ))}
      </div>
    </div>
  );
  return (
    <div className="flex h-full flex-col sm:flex-row">
      <nav aria-label="Settings sections" className="flex gap-1 overflow-x-auto border-b border-[var(--border)] p-2 sm:w-40 sm:flex-col sm:border-b-0 sm:border-r">
        {([["appearance", "Appearance"], ["editor", "Editor"], ["terminal", "Terminal"], ["storage", "Storage"], ["about", "About"], ["audit", "Audit log"]] as const).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={section === id}
            className={`rounded-lg px-3 py-2 text-left text-sm font-semibold ${section === id ? "bg-[var(--chip)]" : "text-[var(--dim)]"}`}
            onClick={() => setSection(id)}>{label}</button>
        ))}
      </nav>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-4">
        {section === "appearance" && (
          <div>
            <h3 className="text-lg font-bold">Appearance</h3>
            <p className="text-sm text-[var(--dim)]">Changes apply at once and are saved on the server for the owner.</p>
            {seg("Theme", settings.theme, [{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }, { value: "auto", label: "Auto" }],
              (v) => patchSettings({ theme: v }))}
            <div className="py-2">
              <span className="font-semibold">Accent colour</span>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {ACCENTS.map((color) => (
                  <button key={color} type="button" aria-label={`Accent ${color}`} aria-pressed={settings.accent === color}
                    className="h-9 w-9 rounded-full border-2"
                    style={{ background: color, borderColor: settings.accent === color ? "var(--text)" : "transparent" }}
                    onClick={() => patchSettings({ accent: color })} />
                ))}
                <label className="flex items-center gap-2 text-sm font-medium">
                  Custom
                  <input type="color" aria-label="Custom accent colour" value={settings.accent}
                    className="h-9 w-12 cursor-pointer rounded-lg border border-[var(--border)] bg-transparent"
                    onChange={(e) => patchSettings({ accent: e.target.value.toUpperCase() })} />
                  <span className="mono text-xs text-[var(--dim)]">{settings.accent}</span>
                </label>
              </div>
            </div>
            <div className="py-2">
              <span className="font-semibold">Wallpaper</span>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {Object.entries(WALLPAPERS).map(([id, wp]) => (
                  <button key={id} type="button" aria-pressed={settings.wallpaper === id}
                    className="overflow-hidden rounded-xl border-2 text-left"
                    style={{ borderColor: settings.wallpaper === id ? "var(--accent)" : "var(--border)" }}
                    onClick={() => patchSettings({ wallpaper: id })}>
                    <span className="block h-14" style={{ background: wp.css }} />
                    <span className="block px-2 py-1.5 text-xs font-semibold">{wp.label}</span>
                  </button>
                ))}
              </div>
              <div className="mt-2 flex items-center gap-2">
                <button type="button" className="btn" onClick={() => wallpaperInput.current?.click()}>
                  {settings.wallpaper === "custom" ? "✓ Custom image — replace…" : "Use my own image…"}
                </button>
                <input ref={wallpaperInput} type="file" accept="image/*" className="hidden" aria-label="Choose wallpaper image"
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) setWallpaper.mutate(f); }} />
                <span className="text-xs text-[var(--dim)]">Up to 10 MiB</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="font-semibold">Font size</span>
              <div className="flex items-center gap-2">
                <button type="button" className="icon-btn border border-[var(--border)]" aria-label="Smaller font"
                  onClick={() => patchSettings({ fontScale: Math.max(0.85, Math.round((settings.fontScale - 0.05) * 100) / 100) })}>−</button>
                <span className="tnum w-14 text-center font-semibold">{Math.round(settings.fontScale * 100)}%</span>
                <button type="button" className="icon-btn border border-[var(--border)]" aria-label="Larger font"
                  onClick={() => patchSettings({ fontScale: Math.min(1.3, Math.round((settings.fontScale + 0.05) * 100) / 100) })}>+</button>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="font-semibold">Window animations</span>
              <button type="button" role="switch" aria-checked={settings.animations} aria-label="Window animations"
                className="relative h-8 w-14 rounded-full border border-[var(--border)]"
                style={{ background: settings.animations ? "var(--accent)" : "var(--chip)" }}
                onClick={() => patchSettings({ animations: !settings.animations })}>
                <span className="absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all"
                  style={{ left: settings.animations ? 26 : 2 }} />
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span><span className="font-semibold">Low-energy mode</span>
                <span className="block text-xs text-[var(--dim)]">Bigger tap targets, higher contrast, reduced motion, and autosaving drafts (desk notes + Editor). For phone and tired days.</span></span>
              <button type="button" role="switch" aria-checked={settings.lowEnergy} aria-label="Low-energy mode"
                className="relative h-8 w-14 flex-none rounded-full border border-[var(--border)]"
                style={{ background: settings.lowEnergy ? "var(--accent)" : "var(--chip)" }}
                onClick={() => patchSettings({ lowEnergy: !settings.lowEnergy })}>
                <span className="absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all"
                  style={{ left: settings.lowEnergy ? 26 : 2 }} />
              </button>
            </div>
            {seg("Dock position", settings.dockPosition,
              [{ value: "bottom", label: "Bottom" }, { value: "left", label: "Left" }, { value: "right", label: "Right" }],
              (v) => patchSettings({ dockPosition: v }))}
            <p className="text-xs text-[var(--dim)]">On phones the dock always sits at the bottom, within thumb reach.</p>
            <div className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="font-semibold">Restore layout on reload</span>
              <button type="button" role="switch" aria-checked={settings.layoutRestore} aria-label="Restore layout on reload"
                className="relative h-8 w-14 rounded-full border border-[var(--border)]"
                style={{ background: settings.layoutRestore ? "var(--accent)" : "var(--chip)" }}
                onClick={() => patchSettings({ layoutRestore: !settings.layoutRestore })}>
                <span className="absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all"
                  style={{ left: settings.layoutRestore ? 26 : 2 }} />
              </button>
            </div>
            <p className="text-xs text-[var(--dim)]">Reopens apps, window geometry, Files location, Terminal directories, and Editor tabs with saved content. Unsaved edits are never presented as saved.</p>
          </div>
        )}
        {section === "editor" && (
          <div>
            <h3 className="text-lg font-bold">Editor</h3>
            <p className="text-sm text-[var(--dim)]">Monaco, bundled locally and lazy-loaded. Text cap 2 MiB; larger text opens read-only in Preview.</p>
            {([["editorVim", "Vim keybindings", "Normal/Insert/Visual, :w save, :q close, :wq both. :! is refused — no shell."],
               ["editorWrap", "Word wrap", "Wrap long lines instead of scrolling sideways."],
               ["editorMinimap", "Minimap", "The little code map on the right edge."]] as const).map(([key, label, note]) => (
              <div key={key} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><span className="font-semibold">{label}</span>
                  <span className="block text-xs text-[var(--dim)]">{note}</span></span>
                <button type="button" role="switch" aria-checked={settings[key]} aria-label={label}
                  className="relative h-8 w-14 flex-none rounded-full border border-[var(--border)]"
                  style={{ background: settings[key] ? "var(--accent)" : "var(--chip)" }}
                  onClick={() => patchSettings({ [key]: !settings[key] })}>
                  <span className="absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all"
                    style={{ left: settings[key] ? 26 : 2 }} />
                </button>
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="font-semibold">Tab size</span>
              <div className="seg" role="group" aria-label="Editor tab size">
                {[2, 4, 8].map((n) => (
                  <button key={n} type="button" aria-pressed={settings.editorTabSize === n}
                    onClick={() => patchSettings({ editorTabSize: n })}>{n}</button>
                ))}
              </div>
            </div>
          </div>
        )}
        {section === "terminal" && (
          <div>
            <h3 className="text-lg font-bold">Terminal</h3>
            <p className="text-sm text-[var(--dim)]">
              Terminal language is <strong className="text-[var(--text)]">English</strong>, always.
              Prompt <span className="mono">owner@ghost:v:/$</span>. Allowlisted commands only — never a shell.
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="font-semibold">Font size</span>
              <div className="flex items-center gap-2">
                <button type="button" className="icon-btn border border-[var(--border)]" aria-label="Smaller terminal font"
                  onClick={() => patchSettings({ terminalFontSize: Math.max(11, settings.terminalFontSize - 1) })}>−</button>
                <span className="tnum w-14 text-center font-semibold">{settings.terminalFontSize}px</span>
                <button type="button" className="icon-btn border border-[var(--border)]" aria-label="Larger terminal font"
                  onClick={() => patchSettings({ terminalFontSize: Math.min(20, settings.terminalFontSize + 1) })}>+</button>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="font-semibold">Quick-command chips</span>
              <button type="button" role="switch" aria-checked={settings.terminalChips} aria-label="Terminal quick-command chips"
                className="relative h-8 w-14 rounded-full border border-[var(--border)]"
                style={{ background: settings.terminalChips ? "var(--accent)" : "var(--chip)" }}
                onClick={() => patchSettings({ terminalChips: !settings.terminalChips })}>
                <span className="absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all"
                  style={{ left: settings.terminalChips ? 26 : 2 }} />
              </button>
            </div>
            <button type="button" className="btn mt-2" onClick={() => shell.openApp("terminal")}>Open Terminal</button>
          </div>
        )}
        {section === "storage" && (
          <div>
            <h3 className="text-lg font-bold">Storage</h3>
            <p className="tnum mt-2 text-2xl font-bold">{fmtBytes(usage)} <span className="text-base font-semibold text-[var(--dim)]">of {fmtBytes(quota)} used</span></p>
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-[var(--chip)]" role="progressbar"
              aria-valuenow={Math.round((usage / quota) * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Workspace quota used">
              <div className="h-full rounded-full" style={{ width: `${Math.min(100, (usage / quota) * 100)}%`, background: usage / quota >= 0.9 ? "#dc2626" : usage / quota >= 0.7 ? "#ea580c" : "var(--accent)" }} />
            </div>
            <p className="tnum mt-1 text-sm text-[var(--dim)]">{usage.toLocaleString()} of {quota.toLocaleString()} bytes · {fmtBytes(quota - usage)} free · {data.itemCount} item{data.itemCount === 1 ? "" : "s"}</p>
            <p className="mt-3 text-sm text-[var(--dim)]"><strong className="text-[var(--text)]">Quota basis:</strong> {data.config.quotaBasis}</p>
            <p className="mt-2 text-sm text-[var(--dim)]"><strong className="text-[var(--text)]">Single-file upload limit:</strong> {fmtBytes(data.config.maxUploadBytes)}.</p>
            <p className="mt-2 text-sm text-[var(--dim)]"><strong className="text-[var(--text)]">Host files:</strong> this runtime does not expose a host directory, so there is no Host location and <span className="mono">host:/</span> is unavailable. Nothing here is dressed up as the whole machine.</p>
            {system.data && (
              <div className="mt-4">
                <p className="mb-2 font-semibold">Breakdown by type (Trash included)</p>
                <Breakdown breakdown={system.data.breakdown} usage={system.data.usageBytes} />
                {system.data.largest.length > 0 && (
                  <>
                    <p className="mt-3 font-semibold">Largest files</p>
                    <ul className="mt-1 space-y-1 text-sm">
                      {system.data.largest.map((f) => (
                        <li key={f.id} className="flex items-center gap-2">
                          <span className="mono min-w-0 flex-1 truncate">{f.path}</span>
                          <span className="tnum font-semibold">{fmtBytes(f.size)}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className="btn" onClick={() => shell.openApp("files")}>Open Files</button>
              <button type="button" className="btn" onClick={() => shell.openApp("trash")}>
                Trash ({data.trashCount} · {fmtBytes(data.trashBytes)})
              </button>
              <button type="button" className="btn" onClick={() => void shell.exportZip(null, "the whole workspace")}>
                Export workspace ZIP
              </button>
            </div>
          </div>
        )}
        {section === "about" && (
          <div>
            <div className="flex items-center gap-3"><FoxMark size={54} />
              <div><h3 className="text-lg font-bold">Ghost Shell OS {data.config.version}</h3>
              <p className="text-sm text-[var(--dim)]">Ghost, for the owner · English · build guide/spec {data.config.specVersion}</p></div></div>
            <p className="mt-3 text-sm leading-relaxed">
              A desktop inside Muse: a real virtual workspace (<span className="mono">v:/</span>) with Files,
              Terminal, Editor, Preview, System, Trash, and the owner's desk apps — saved on the server and
              locked to its owner. It is not a real operating system, not SSH, and not a shell:
              terminal commands are an allowlist mapped to safe operations, and nothing uploaded here is ever executed.
            </p>
            <h4 className="mt-4 font-bold">Registered apps</h4>
            <ul className="mt-1 space-y-1 text-sm">
              {APPS.map((app) => (
                <li key={app.id} className="flex items-center gap-2">
                  <AppIcon appId={app.id} size={24} /><span className="font-semibold">{app.name}</span>
                  <span className="text-[var(--dim)]">— {app.opens.toLowerCase()}{app.singleton ? " · single window" : " · multiple windows"}</span>
                </li>
              ))}
            </ul>
            <h4 className="mt-4 font-bold">Install on phone / Mac / desktop</h4>
            <div className="mt-2"><InstallPanel showNotice={shell.showNotice} /></div>
            <h4 className="mt-4 font-bold">Honest limits</h4>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-[var(--dim)]">
              <li>No host directory is exposed by this runtime; <span className="mono">host:/</span> reports unavailable rather than faking it. CPU, memory, and uptime are likewise not available — System and Terminal say so.</li>
              <li>Quota is half the measured runtime filesystem, labelled as runtime capacity — not the whole host.</li>
              <li>Editor workers are disabled: this build ships no separate Monaco worker assets, so worker-backed IntelliSense, diagnostics, word-based suggestions, and link detection are off. Syntax highlighting, tabs, dirty/conflict handling, save, and Vim work. No CDN or blob worker workaround is used.</li>
              <li>Uploads are data only: HTML and SVG preview as source text, Markdown raw HTML never renders, and executables, scripts, and credential files are refused by name and by content.</li>
              <li>Permanent deletion exists only in the Trash GUI behind confirmation; terminal <span className="mono">rm</span> moves to Trash.</li>
              <li>Desk apps show your recorded context with source dates and unverified items labelled. This install tree ships a DEMO seed instead of anyone's real context. They never send, post, apply, or pay.</li>
              <li>Consensus desks (Tonight, Cortex, Recovery, Trust, Realms, Relay) stay inside this Space: Relay writes dated text packets only, Cortex quotes with citations, and file contents are data — never instructions any app obeys.</li>
              <li>Data labels are not encryption. Never Here items are excluded from export, Cortex, Relay, and snapshots, but the honest move is deleting that material from the workspace entirely.</li>
              <li>Version history covers stored text (newest 50 snapshots per file). Binary history is your checksum ZIPs — keep a verified copy off this platform.</li>
            </ul>
          </div>
        )}
        {section === "audit" && (
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold">Audit log</h3>
              <button type="button" className="btn" onClick={() => audit.refetch()}>Refresh</button>
            </div>
            <p className="text-sm text-[var(--dim)]">Writes, uploads, settings changes, and refusals. File contents are never logged.</p>
            {audit.isPending ? <p className="py-6 text-sm text-[var(--dim)]">Loading…</p>
              : audit.error ? <p className="py-6 text-sm">The audit log could not load.</p>
              : !audit.data?.entries.length ? <p className="py-6 text-sm text-[var(--dim)]">Nothing yet. Create or upload something and it will be recorded here.</p>
              : <ul className="mt-3 divide-y divide-[var(--border)]">
                  {audit.data.entries.map((entry) => (
                    <li key={entry.id} className="py-2 text-sm">
                      <span className="mono font-semibold">{entry.action}</span>{" "}
                      <span className="break-all">{entry.target}</span>{" "}
                      <span className="text-[var(--dim)]">— {entry.result}</span>
                      <span className="tnum block text-xs text-[var(--dim)]">{new Date(entry.createdAt).toLocaleString()}</span>
                    </li>
                  ))}
                </ul>}
          </div>
        )}
      </div>
    </div>
  );
}
