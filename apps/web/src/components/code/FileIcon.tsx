import {
  Braces,
  File,
  FileCode2,
  FileJson,
  FileText,
  FileType,
  Folder,
  FolderOpen,
  Globe,
  Hash,
  Image,
  type LucideIcon,
  Settings,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getFileExtension } from "./file-tree";

interface IconSpec {
  readonly icon: LucideIcon;
  readonly className: string;
}

const CONFIG_FILE_PATTERN = /(^|\.)(config|rc)\.[cm]?[jt]s$|^\.[a-z]+rc$|^\.gitignore$|^\.env/i;

const ICON_BY_EXTENSION: Readonly<Record<string, IconSpec>> = {
  tsx: { icon: FileCode2, className: "text-sky-400" },
  jsx: { icon: FileCode2, className: "text-cyan-400" },
  ts: { icon: FileType, className: "text-blue-500" },
  mts: { icon: FileType, className: "text-blue-500" },
  js: { icon: FileType, className: "text-yellow-400" },
  mjs: { icon: FileType, className: "text-yellow-400" },
  cjs: { icon: FileType, className: "text-yellow-400" },
  json: { icon: FileJson, className: "text-amber-400" },
  css: { icon: Hash, className: "text-tide-400" },
  scss: { icon: Hash, className: "text-pink-400" },
  html: { icon: Globe, className: "text-orange-500" },
  md: { icon: FileText, className: "text-sky-300" },
  mdx: { icon: FileText, className: "text-sky-300" },
  sql: { icon: Braces, className: "text-emerald-400" },
  svg: { icon: Image, className: "text-amber-500" },
  png: { icon: Image, className: "text-tide-400" },
  jpg: { icon: Image, className: "text-tide-400" },
  jpeg: { icon: Image, className: "text-tide-400" },
  gif: { icon: Image, className: "text-tide-400" },
  webp: { icon: Image, className: "text-tide-400" },
};

const CONFIG_ICON: IconSpec = { icon: Settings, className: "text-[#a39d90]" };
const DEFAULT_ICON: IconSpec = { icon: File, className: "text-muted-foreground" };

export function resolveFileIcon(path: string): IconSpec {
  const name = path.split("/").pop() ?? path;
  if (CONFIG_FILE_PATTERN.test(name)) return CONFIG_ICON;
  return ICON_BY_EXTENSION[getFileExtension(path)] ?? DEFAULT_ICON;
}

export function FileIcon({ path, className }: { path: string; className?: string }) {
  const { icon: Icon, className: tone } = resolveFileIcon(path);
  return <Icon className={cn("h-4 w-4 shrink-0", tone, className)} aria-hidden="true" />;
}

const FOLDER_TONES: Readonly<Record<string, string>> = {
  src: "text-emerald-400",
  components: "text-amber-400",
  lib: "text-teal-400",
  types: "text-blue-400",
  hooks: "text-rose-400",
  public: "text-sky-400",
  assets: "text-tide-400",
  styles: "text-tide-400",
  plugins: "text-orange-400",
};

export function FolderIcon({ name, isOpen }: { name: string; isOpen: boolean }) {
  const Icon = isOpen ? FolderOpen : Folder;
  const tone = FOLDER_TONES[name.toLowerCase()] ?? "text-ember-300";
  return <Icon className={cn("h-4 w-4 shrink-0", tone)} aria-hidden="true" />;
}
