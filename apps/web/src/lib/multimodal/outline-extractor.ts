import {
  type AiProvider,
  type DesignOutlinePayload,
  DesignOutlinePayloadSchema,
  type UrlSnapshot,
} from "@spark/shared";
import { generateText, type ImagePart, type TextPart } from "ai";
import { createAiLanguageModel } from "@/lib/ai-provider";
import { buildOutlineUserPrompt, OUTLINE_SYSTEM_PROMPT } from "@/lib/prompts";

export interface ExtractionImageInput {
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}

export interface ExtractDesignOutlineParams {
  provider: AiProvider;
  modelId: string;
  apiKey: string | null;
  isMockMode: boolean;
  promptText: string;
  images: ExtractionImageInput[];
  urlSnapshot?: UrlSnapshot | null;
  sanitizedUrlContextXml?: string | null;
  abortSignal?: AbortSignal;
}

function parseOutlineJson(rawText: string): unknown {
  const trimmed = rawText.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // Try code fence
  }
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence?.[1]) {
    try {
      return JSON.parse(fence[1].trim());
    } catch {
      // Try outer braces
    }
  }
  const first = trimmed.indexOf("{");
  const last = trimmed.lastIndexOf("}");
  if (first !== -1 && last > first) {
    return JSON.parse(trimmed.slice(first, last + 1));
  }
  throw new Error("Model did not return valid JSON for the design outline.");
}

function buildDeterministicMockOutline(params: ExtractDesignOutlineParams): DesignOutlinePayload {
  const colors = params.urlSnapshot?.colors ?? [];
  const primaryHex = colors[0] ?? "#2563EB";
  const accentHex = colors[1] ?? "#0EA5E9";
  const bgHex = colors[2] ?? "#0F172A";
  const surfaceHex = colors[3] ?? "#1E293B";
  const textHex = "#F8FAFC";

  const headingFont = params.urlSnapshot?.fonts[0] ?? "Plus Jakarta Sans";
  const bodyFont = params.urlSnapshot?.fonts[1] ?? "Inter";
  const urlHeadings = params.urlSnapshot?.headings.slice(0, 3) ?? [];

  const sourceHint =
    params.urlSnapshot?.title ||
    (params.images.length > 0
      ? `${params.images.length} uploaded design reference${params.images.length > 1 ? "s" : ""}`
      : "creator prompt");

  return {
    appSummary: `${params.promptText} (seeded from ${sourceHint})`,
    palette: [
      {
        id: "pal-primary",
        role: "Primary",
        hex: primaryHex,
        usage: "Primary CTAs and active states",
      },
      {
        id: "pal-accent",
        role: "Accent",
        hex: accentHex,
        usage: "Highlights, badges, and interactive focus",
      },
      { id: "pal-bg", role: "Background", hex: bgHex, usage: "Main canvas background" },
      {
        id: "pal-surface",
        role: "Surface",
        hex: surfaceHex,
        usage: "Cards, panels, and elevated containers",
      },
      { id: "pal-text", role: "Text", hex: textHex, usage: "Primary headings and body copy" },
    ],
    typography: {
      headingFont,
      bodyFont,
      monoFont: "JetBrains Mono",
      scaleNotes:
        "Display headings with tight tracking; 16px readable body copy and tabular metrics.",
    },
    layoutSections: [
      {
        id: "sec-header",
        name: urlHeadings[0] || "Navigation Header",
        description: "Sticky top navigation bar with brand mark, primary links, and action CTA.",
        enabled: true,
      },
      {
        id: "sec-hero",
        name: urlHeadings[1] || "Hero & Primary Workspace",
        description:
          "Focused value proposition with structured feature grid and interactive controls.",
        enabled: true,
      },
      {
        id: "sec-details",
        name: urlHeadings[2] || "Content & Data Cards",
        description:
          "Responsive multi-column card layout displaying core records and status indicators.",
        enabled: true,
      },
    ],
    componentHierarchy: [
      {
        id: "comp-shell",
        name: "AppShell",
        role: "Top-level responsive page layout",
        enabled: true,
      },
      {
        id: "comp-nav",
        name: "TopNavBar",
        role: "Brand header and route navigation",
        parentId: "comp-shell",
        enabled: true,
      },
      {
        id: "comp-main",
        name: "MainContentGrid",
        role: "Primary workspace cards and actions",
        parentId: "comp-shell",
        enabled: true,
      },
    ],
    additionalNotes:
      params.images.length > 0
        ? `Extracted visual tokens from ${params.images.length} image(s)${params.urlSnapshot ? ` and ${params.urlSnapshot.title}` : ""}.`
        : params.urlSnapshot
          ? `Extracted tokens from ${params.urlSnapshot.title} (${params.urlSnapshot.landmarkCount} landmarks).`
          : "",
  };
}

export async function extractDesignOutline(
  params: ExtractDesignOutlineParams
): Promise<DesignOutlinePayload> {
  if (params.isMockMode || !params.apiKey) {
    return DesignOutlinePayloadSchema.parse(buildDeterministicMockOutline(params));
  }

  const contentParts: Array<TextPart | ImagePart> = [];

  contentParts.push({
    type: "text",
    text: buildOutlineUserPrompt({
      promptText: params.promptText,
      sanitizedUrlContextXml: params.sanitizedUrlContextXml,
    }),
  });

  for (const img of params.images) {
    contentParts.push({
      type: "image",
      image: img.buffer,
      mediaType: img.mimeType,
    });
  }

  const result = await generateText({
    model: createAiLanguageModel(params.provider, params.modelId, params.apiKey),
    abortSignal: params.abortSignal,
    system: OUTLINE_SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: contentParts,
      },
    ],
  });

  const rawJson = parseOutlineJson(result.text);
  const parsed = DesignOutlinePayloadSchema.safeParse(rawJson);
  if (!parsed.success) {
    throw new Error(
      `Model returned an invalid design outline structure: ${parsed.error.issues[0]?.message ?? "validation failed"}`
    );
  }

  return parsed.data;
}
