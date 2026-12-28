import { readFileSync } from "node:fs";

export const dashboardCss = readFileSync(new URL("../dist/ui.css", import.meta.url), "utf8");

export interface PaletteModeColors {
  primary: string;
  secondary: string;
  success: string;
  warning: string;
  danger: string;
  textColor: string;
  mutedColor: string;
  series: [string, string, string, string, string, string];
}

export type GenericPaletteId = "slate-blue" | "emerald-mineral" | "warm-sand" | "indigo-quartz" | "high-contrast";

export interface PaletteSpec {
  id: GenericPaletteId;
  order: number;
  label: string;
  labelEn: string;
  description: string;
  descriptionEn: string;
  light: PaletteModeColors;
  dark: PaletteModeColors;
}

export const PALETTES: PaletteSpec[] = [
  {
    id: "slate-blue",
    order: 1,
    label: "1 · Azul Ardósia",
    labelEn: "1 · Slate Blue",
    description: "Ardósia fria com azul corporativo e alto contraste em cartões.",
    descriptionEn: "Crisp cool slate canvas with steel blue and sharp card separation.",
    light: {
      primary: "#2573B8",
      secondary: "#15806B",
      success: "#0F6B58",
      warning: "#7A4904",
      danger: "#B02A37",
      textColor: "#111E2E",
      mutedColor: "#4B5E73",
      series: ["#2573B8", "#15806B", "#6466C4", "#A86C16", "#BD4652", "#2E8FA3"]
    },
    dark: {
      primary: "#4EA3E3",
      secondary: "#3EB49B",
      success: "#3EB49B",
      warning: "#DDA24B",
      danger: "#F07C86",
      textColor: "#E6EEF7",
      mutedColor: "#8FA3B8",
      series: ["#4EA3E3", "#3EB49B", "#888DE0", "#DDA24B", "#E0727C", "#52B5C7"]
    }
  },
  {
    id: "emerald-mineral",
    order: 2,
    label: "2 · Verde Mineral",
    labelEn: "2 · Mineral Emerald",
    description: "Eucalipto mineral e verde-pinho suave para uso prolongado.",
    descriptionEn: "Mineral eucalyptus surfaces with soft pine-emerald accents.",
    light: {
      primary: "#0F8266",
      secondary: "#2B8040",
      success: "#146E48",
      warning: "#754909",
      danger: "#A83242",
      textColor: "#10261F",
      mutedColor: "#3F5D52",
      series: ["#0F8266", "#2B8040", "#1B7896", "#9C6314", "#B5435B", "#5C8026"]
    },
    dark: {
      primary: "#52B2BF",
      secondary: "#61B88E",
      success: "#61B88E",
      warning: "#D9A862",
      danger: "#E87A86",
      textColor: "#E4ECEC",
      mutedColor: "#93A6AA",
      series: ["#52B2BF", "#61B88E", "#8A9CD1", "#D9A862", "#D97F88", "#91BA6B"]
    }
  },
  {
    id: "warm-sand",
    order: 3,
    label: "3 · Areia & Terracota",
    labelEn: "3 · Warm Sand",
    description: "Tom areia quente com acentos terracota e menor emissão azul.",
    descriptionEn: "Warm sand-parchment surface with terracotta accents and reduced blue light.",
    light: {
      primary: "#B55022",
      secondary: "#267848",
      success: "#1F6B41",
      warning: "#7A4604",
      danger: "#A82C2C",
      textColor: "#261D14",
      mutedColor: "#5C4F40",
      series: ["#B55022", "#267848", "#966912", "#784E87", "#366C8A", "#BA3F42"]
    },
    dark: {
      primary: "#E0824F",
      secondary: "#4EB59C",
      success: "#4EB59C",
      warning: "#D9AE62",
      danger: "#E87A7C",
      textColor: "#ECEAE4",
      mutedColor: "#A69E92",
      series: ["#E0824F", "#4EB59C", "#D9AE62", "#A98BC7", "#5BA4CF", "#DE7A7A"]
    }
  },
  {
    id: "indigo-quartz",
    order: 4,
    label: "4 · Índigo Quartzo",
    labelEn: "4 · Indigo Quartz",
    description: "Base quartzo suave com índigo profundo para painéis analíticos.",
    descriptionEn: "Soft lavender-quartz canvas with deep indigo accents for analytics panels.",
    light: {
      primary: "#5644C4",
      secondary: "#128088",
      success: "#0F6E5E",
      warning: "#784504",
      danger: "#AD264D",
      textColor: "#16152E",
      mutedColor: "#4D5073",
      series: ["#5644C4", "#9E3874", "#128088", "#9E6014", "#B53652", "#2D62BA"]
    },
    dark: {
      primary: "#7D74F0",
      secondary: "#3EC1B0",
      success: "#3EC1B0",
      warning: "#E0A55A",
      danger: "#F0768D",
      textColor: "#EAEDF7",
      mutedColor: "#96A0BD",
      series: ["#7D74F0", "#3EC1B0", "#CC6BA1", "#E0A55A", "#E37B89", "#6BBCE0"]
    }
  },
  {
    id: "high-contrast",
    order: 5,
    label: "5 · Neutro Alto Contraste",
    labelEn: "5 · Neutral High Contrast",
    description: "Fundo neutro de alto contraste com série segura para daltonismo.",
    descriptionEn: "High-contrast neutral canvas with colorblind-safe chart series.",
    light: {
      primary: "#0072B2",
      secondary: "#00805C",
      success: "#007052",
      warning: "#764B00",
      danger: "#B54400",
      textColor: "#111827",
      mutedColor: "#485566",
      series: ["#0072B2", "#00805C", "#C24B00", "#A64F7E", "#2B8AC2", "#9E6800"]
    },
    dark: {
      primary: "#4DA3D9",
      secondary: "#2CC295",
      success: "#2CC295",
      warning: "#F0B43A",
      danger: "#F08742",
      textColor: "#E8EEF5",
      mutedColor: "#95A5B6",
      series: ["#4DA3D9", "#2CC295", "#F0B43A", "#DC92BC", "#6FC5F2", "#EB7B30"]
    }
  }
];

export const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <rect width="64" height="64" rx="16" fill="#044066"/>
  <circle cx="32" cy="32" r="20" stroke="#38bdf8" stroke-width="2.5" stroke-dasharray="6 4" opacity="0.7"/>
  <rect x="20" y="20" width="24" height="10" rx="3" stroke="#38bdf8" stroke-width="2.5" fill="#0b5582"/>
  <rect x="20" y="34" width="24" height="10" rx="3" stroke="#38bdf8" stroke-width="2.5" fill="#0b5582"/>
  <circle cx="25.5" cy="25" r="2" fill="#d1b585"/>
  <circle cx="25.5" cy="39" r="2" fill="#34d399"/>
  <path d="M31 25h8M31 39h8" stroke="#e0f2fe" stroke-width="2.2" stroke-linecap="round"/>
  <circle cx="32" cy="12" r="2.5" fill="#d1b585"/>
  <circle cx="32" cy="52" r="2.5" fill="#d1b585"/>
  <circle cx="12" cy="32" r="2.5" fill="#38bdf8"/>
  <circle cx="52" cy="32" r="2.5" fill="#38bdf8"/>
</svg>`;

export function renderPrePaintScript(nonce: string): string {
  return `<script nonce="${nonce}">(function(){try{var p=localStorage.getItem("ars-ui-palette")||localStorage.getItem("ars-factory-palette");var legacy={"clinical-slate":"slate-blue","nordic-biotech":"emerald-mineral","warm-paper":"warm-sand","biotech-indigo":"indigo-quartz","okabe-ito":"high-contrast"};if(p&&legacy[p])p=legacy[p];var ok={"slate-blue":1,"emerald-mineral":1,"warm-sand":1,"indigo-quartz":1,"high-contrast":1};document.documentElement.dataset.palette=(p&&ok[p])?p:"slate-blue";var t=localStorage.getItem("ars-ui-theme")||localStorage.getItem("ars-factory-theme")||localStorage.getItem("theme")||"system";var dark=t==="dark"||(t==="system"&&window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.remove("light","dark");document.documentElement.classList.add(dark?"dark":"light");document.documentElement.style.colorScheme=dark?"dark":"light";var l=localStorage.getItem("ars-ui-language")||localStorage.getItem("ars-factory-language")||localStorage.getItem("arsvita-genomics-language")||"pt";l=(l==="en"||l==="en-US")?"en":"pt";document.documentElement.lang=(l==="en"?"en":"pt-BR");document.documentElement.dataset.lang=l;}catch(e){document.documentElement.dataset.palette="slate-blue";document.documentElement.classList.add("dark");document.documentElement.lang="pt-BR";document.documentElement.dataset.lang="pt";}})();</script>`;
}

export function renderPalettePickerMarkup(): string {
  const defaultP = PALETTES[0];
  return `<div id="palette-picker-wrap" class="relative">
    <button id="btn-palette-toggle" type="button" aria-expanded="false" aria-haspopup="dialog" aria-label="Paleta de cores" title="Alterar paleta de cores" data-i18n-aria-label="palette.buttonAria" data-i18n-title="palette.buttonTitle" class="px-2.5 py-1.5 rounded-xl border border-border bg-card hover:bg-muted/70 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer">
      <i class="fa-solid fa-palette text-clinical-500 text-[12px]"></i>
      <span class="inline-flex items-center shrink-0" aria-hidden="true">
        <span id="palette-dot-a" class="w-2.5 h-2.5 rounded-full border border-white/60 shadow-2xs bg-clinical-500"></span>
        <span id="palette-dot-b" class="-ml-1 w-2 h-2 rounded-full border border-white/60 bg-status-warning"></span>
      </span>
      <span id="palette-order-label" class="font-mono text-[11px]">${defaultP.order}</span>
      <i id="palette-chevron" class="fa-solid fa-chevron-down text-[10px] text-muted-foreground transition-transform"></i>
    </button>
    <div id="palette-popover" role="dialog" aria-modal="false" aria-label="Seletor de paleta de cores" data-i18n-aria-label="palette.dialogAria" class="hidden fixed inset-x-3 top-16 sm:inset-auto sm:absolute sm:right-0 sm:top-full sm:mt-2 sm:w-80 max-w-[calc(100vw-1.5rem)] p-2 rounded-2xl border border-border bg-card shadow-2xl z-50 space-y-1">
      <div class="px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground" data-i18n="palette.heading">Paleta do Workspace</div>
      <div id="palette-options-list" class="space-y-1"></div>
    </div>
  </div>`;
}

export const SIDEBAR_WATERMARK_SVG = `<div aria-hidden="true" class="pointer-events-none select-none absolute inset-0 overflow-hidden text-clinical-500 opacity-[0.07] dark:opacity-[0.10]">
  <svg viewBox="0 0 280 760" preserveAspectRatio="xMidYMid slice" class="w-full h-full" fill="none">
    <!-- Subtle infrastructure grid lines -->
    <g opacity="0.45" stroke="currentColor" stroke-width="1">
      <line x1="40" y1="0" x2="40" y2="760" stroke-dasharray="4 8"/>
      <line x1="140" y1="0" x2="140" y2="760" stroke-dasharray="4 8"/>
      <line x1="240" y1="0" x2="240" y2="760" stroke-dasharray="4 8"/>
      <line x1="0" y1="180" x2="280" y2="180" stroke-dasharray="4 8"/>
      <line x1="0" y1="580" x2="280" y2="580" stroke-dasharray="4 8"/>
    </g>
    <!-- Top server rack / cluster nodes -->
    <g stroke="currentColor" stroke-width="2">
      <rect x="64" y="48" width="152" height="30" rx="6"/>
      <circle cx="82" cy="63" r="3" fill="currentColor"/>
      <line x1="96" y1="63" x2="196" y2="63" stroke-linecap="round"/>
      <rect x="64" y="90" width="152" height="30" rx="6"/>
      <circle cx="82" cy="105" r="3" fill="currentColor"/>
      <line x1="96" y1="105" x2="180" y2="105" stroke-linecap="round"/>
      <path d="M140 120 v46" stroke-linecap="round"/>
    </g>
    <!-- Central 360° Mission Control radar & topology -->
    <g stroke="currentColor">
      <circle cx="140" cy="340" r="108" stroke-width="1.5" stroke-dasharray="6 6" opacity="0.7"/>
      <circle cx="140" cy="340" r="74" stroke-width="2"/>
      <circle cx="140" cy="340" r="40" stroke-width="1.8" stroke-dasharray="4 4"/>
      <polygon points="140,312 164,326 164,354 140,368 116,354 116,326" stroke-width="2.2"/>
      <circle cx="140" cy="340" r="6" fill="currentColor"/>
      <!-- Satellite system nodes connected to hub -->
      <line x1="140" y1="232" x2="140" y2="266" stroke-width="1.8"/>
      <line x1="140" y1="414" x2="140" y2="448" stroke-width="1.8"/>
      <line x1="32" y1="340" x2="66" y2="340" stroke-width="1.8"/>
      <line x1="214" y1="340" x2="248" y2="340" stroke-width="1.8"/>
      <circle cx="140" cy="224" r="8" stroke-width="2"/>
      <circle cx="140" cy="456" r="8" stroke-width="2"/>
      <circle cx="24" cy="340" r="8" stroke-width="2"/>
      <circle cx="256" cy="340" r="8" stroke-width="2"/>
    </g>
    <!-- Bottom telemetry & control bus -->
    <g stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M140 464 v56 l-52 36 v48"/>
      <path d="M140 520 l52 36 v48"/>
      <path d="M36 660 H82 L102 630 L124 686 L146 644 L168 672 L192 660 H244"/>
      <circle cx="88" cy="604" r="5" fill="currentColor"/>
      <circle cx="192" cy="604" r="5" fill="currentColor"/>
    </g>
  </svg>
</div>`;
