import type { ProjectFile } from "@spark/shared";
import { parseGeneratedFilesPayload } from "@/lib/ai-provider";
import {
  extractFilesFromMarkdownBlocks,
  sanitizeGeneratedFileContent,
  sanitizeStreamFilePath,
} from "./code-sanitizer";

export type SparkStreamEvent =
  | { type: "summary_delta"; delta: string }
  | { type: "file_start"; path: string }
  | { type: "file_delta"; path: string; delta: string }
  | { type: "file_complete"; path: string; content: string };

type ParserMode = "outside" | "in_summary" | "in_file";

const SUMMARY_OPEN_REGEX = /<spark_summary\b[^>]*>/i;
const SUMMARY_CLOSE_REGEX = /<\/spark_summary>/i;
const FILE_OPEN_REGEX = /<spark_file\b[^>]*\bpath=["']([^"']+)["'][^>]*>/i;
const FILE_CLOSE_REGEX = /<\/spark_file>/i;
const FILE_CLOSE_RESERVE = "</spark_file>".length;
const SUMMARY_CLOSE_RESERVE = "</spark_summary>".length;

/**
 * Incrementally parses `<spark_summary>` and `<spark_file path="...">` blocks
 * from a live LLM text stream, with automatic JSON fallback on finalize().
 */
export class SparkStreamParser {
  private mode: ParserMode = "outside";
  private buffer = "";
  private rawFullText = "";
  private activeFilePath: string | null = null;
  private activeFileContent = "";
  private summaryParts: string[] = [];
  private completedFiles = new Map<string, string>();
  private sawTagProtocol = false;

  public push(chunk: string): SparkStreamEvent[] {
    if (!chunk) return [];
    this.rawFullText += chunk;
    this.buffer += chunk;

    const events: SparkStreamEvent[] = [];

    while (this.buffer.length > 0) {
      if (this.mode === "outside") {
        const summaryMatch = SUMMARY_OPEN_REGEX.exec(this.buffer);
        const summaryIdx = summaryMatch ? summaryMatch.index : -1;
        const fileMatch = FILE_OPEN_REGEX.exec(this.buffer);
        const fileIdx = fileMatch ? fileMatch.index : -1;

        if (summaryMatch && summaryIdx !== -1 && (fileIdx === -1 || summaryIdx < fileIdx)) {
          this.sawTagProtocol = true;
          this.buffer = this.buffer.slice(summaryIdx + summaryMatch[0].length);
          this.mode = "in_summary";
          continue;
        }

        if (fileMatch && fileIdx !== -1) {
          this.sawTagProtocol = true;
          const safePath = sanitizeStreamFilePath(fileMatch[1] ?? "");
          this.buffer = this.buffer.slice(fileIdx + fileMatch[0].length);
          if (safePath) {
            this.mode = "in_file";
            this.activeFilePath = safePath;
            this.activeFileContent = "";
            events.push({ type: "file_start", path: safePath });
          }
          continue;
        }

        // Keep only a small suffix in case an opening tag spans across chunks
        const lastLt = this.buffer.lastIndexOf("<");
        if (lastLt !== -1) {
          this.buffer = this.buffer.slice(lastLt);
        } else {
          this.buffer = "";
        }
        break;
      }

      if (this.mode === "in_summary") {
        const closeMatch = SUMMARY_CLOSE_REGEX.exec(this.buffer);
        const closeIdx = closeMatch ? closeMatch.index : -1;
        if (closeMatch && closeIdx !== -1) {
          const delta = this.buffer.slice(0, closeIdx);
          if (delta) {
            this.summaryParts.push(delta);
            events.push({ type: "summary_delta", delta });
          }
          this.buffer = this.buffer.slice(closeIdx + closeMatch[0].length);
          this.mode = "outside";
          continue;
        }

        const safeLen = Math.max(0, this.buffer.length - SUMMARY_CLOSE_RESERVE);
        if (safeLen > 0) {
          const delta = this.buffer.slice(0, safeLen);
          this.summaryParts.push(delta);
          events.push({ type: "summary_delta", delta });
          this.buffer = this.buffer.slice(safeLen);
        }
        break;
      }

      if (this.mode === "in_file") {
        const closeMatch = FILE_CLOSE_REGEX.exec(this.buffer);
        const closeIdx = closeMatch ? closeMatch.index : -1;
        if (closeMatch && closeIdx !== -1) {
          const tail = this.buffer.slice(0, closeIdx);
          if (tail && this.activeFilePath) {
            this.activeFileContent += tail;
            events.push({ type: "file_delta", path: this.activeFilePath, delta: tail });
          }
          if (this.activeFilePath) {
            const cleanContent = sanitizeGeneratedFileContent(
              this.activeFilePath,
              this.activeFileContent
            );
            this.completedFiles.set(this.activeFilePath, cleanContent);
            events.push({
              type: "file_complete",
              path: this.activeFilePath,
              content: cleanContent,
            });
          }
          this.activeFilePath = null;
          this.activeFileContent = "";
          this.buffer = this.buffer.slice(closeIdx + closeMatch[0].length);
          this.mode = "outside";
          continue;
        }

        const safeLen = Math.max(0, this.buffer.length - FILE_CLOSE_RESERVE);
        if (safeLen > 0 && this.activeFilePath) {
          const delta = this.buffer.slice(0, safeLen);
          this.activeFileContent += delta;
          events.push({ type: "file_delta", path: this.activeFilePath, delta });
          this.buffer = this.buffer.slice(safeLen);
        }
        break;
      }
    }

    return events;
  }

  /**
   * Flushes any trailing unclosed tags or falls back to JSON extraction if the model
   * ignored streaming XML blocks and emitted JSON instead.
   */
  public finalize(): {
    summary: string;
    files: ProjectFile[];
    fallbackEvents: SparkStreamEvent[];
  } {
    const fallbackEvents: SparkStreamEvent[] = [];

    if (this.mode === "in_summary" && this.buffer) {
      this.summaryParts.push(this.buffer);
      fallbackEvents.push({ type: "summary_delta", delta: this.buffer });
      this.buffer = "";
      this.mode = "outside";
    } else if (this.mode === "in_file" && this.activeFilePath) {
      const remaining = this.activeFileContent + this.buffer;
      const cleanContent = sanitizeGeneratedFileContent(this.activeFilePath, remaining);
      if (cleanContent.trim()) {
        this.completedFiles.set(this.activeFilePath, cleanContent);
        if (this.buffer) {
          fallbackEvents.push({
            type: "file_delta",
            path: this.activeFilePath,
            delta: this.buffer,
          });
        }
        fallbackEvents.push({
          type: "file_complete",
          path: this.activeFilePath,
          content: cleanContent,
        });
      }
      this.activeFilePath = null;
      this.activeFileContent = "";
      this.buffer = "";
      this.mode = "outside";
    }

    if (this.completedFiles.size === 0 && !this.sawTagProtocol) {
      const jsonFallback = parseGeneratedFilesPayload(this.rawFullText);
      if (jsonFallback && jsonFallback.files.length > 0) {
        if (jsonFallback.summary) {
          this.summaryParts.push(jsonFallback.summary);
          fallbackEvents.push({ type: "summary_delta", delta: jsonFallback.summary });
        }
        for (const file of jsonFallback.files) {
          const clean = sanitizeGeneratedFileContent(file.path, file.content);
          this.completedFiles.set(file.path, clean);
          fallbackEvents.push({ type: "file_start", path: file.path });
          fallbackEvents.push({ type: "file_complete", path: file.path, content: clean });
        }
      } else {
        const mdFiles = extractFilesFromMarkdownBlocks(this.rawFullText);
        for (const file of mdFiles) {
          this.completedFiles.set(file.path, file.content);
          fallbackEvents.push({ type: "file_start", path: file.path });
          fallbackEvents.push({ type: "file_complete", path: file.path, content: file.content });
        }
      }
    }

    const summary = this.summaryParts.join("").trim();
    const files: ProjectFile[] = Array.from(this.completedFiles.entries()).map(
      ([path, content]) => ({ path, content })
    );

    return { summary, files, fallbackEvents };
  }
}
