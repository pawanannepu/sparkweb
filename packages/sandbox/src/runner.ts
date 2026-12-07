import type {
  PreviewErrorPayload,
  PreviewStatus,
  ProjectFile,
  SnapshotFilesMap,
} from "@spark/shared";
import { WebContainer, type WebContainerProcess } from "@webcontainer/api";
import { parsePreviewDiagnostic } from "./diagnostics";
import {
  filterSourceFiles,
  STARTER_TEMPLATE_FILES,
  toWebContainerFileSystemTree,
  upgradeLegacyDbTemplate,
} from "./template";

export interface WebContainerRunnerCallbacks {
  onStatusChange?: (status: PreviewStatus) => void;
  onReady?: (url: string) => void;
  onError?: (error: PreviewErrorPayload) => void;
  onLog?: (line: string) => void;
  /** Vite is reloading the app page, so the app will run its startup code again. */
  onAppReload?: () => void;
}

const ANSI_ESCAPE_REGEX = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");

function stripAnsiCodes(input: string): string {
  return input.replace(ANSI_ESCAPE_REGEX, "");
}

function isTransientViteRestartError(cleanOutput: string): boolean {
  const lower = cleanOutput.toLowerCase();
  return (
    lower.includes("the server is being restarted or closed") ||
    lower.includes("request is outdated") ||
    lower.includes("new dependencies optimized") ||
    lower.includes("re-optimizing")
  );
}

/** Vite lines announcing a full page reload of the running app. */
export function isViteReloadOutput(cleanOutput: string): boolean {
  return /\bpage reload\b|optimized dependencies changed\. reloading/i.test(cleanOutput);
}

/**
 * A stable signature of the dependencies in a package.json, or null when it does not parse.
 * Only a change here needs `npm install`; renames or script edits do not.
 */
export function packageDependencySignature(content: string | undefined): string | null {
  if (content === undefined) return null;
  try {
    const pkg = JSON.parse(content) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const sortEntries = (deps: Record<string, string> = {}) =>
      Object.entries(deps).sort(([a], [b]) => a.localeCompare(b));
    return JSON.stringify([sortEntries(pkg.dependencies), sortEntries(pkg.devDependencies)]);
  } catch {
    return null;
  }
}

function isFatalViteOutputError(cleanOutput: string): boolean {
  if (isTransientViteRestartError(cleanOutput)) {
    return false;
  }
  const lower = cleanOutput.toLowerCase();
  return (
    cleanOutput.includes("Error:") ||
    lower.includes("[error]") ||
    lower.includes("failed to resolve") ||
    lower.includes("syntaxerror") ||
    lower.includes("transform failed") ||
    lower.includes("build failed") ||
    lower.includes("pre-transform error") ||
    lower.includes("internal server error")
  );
}

export class WebContainerRunner {
  private container: WebContainer | null = null;
  private bootPromise: Promise<string> | null = null;
  private status: PreviewStatus = "idle";
  private serverUrl: string | null = null;
  private devProcess: WebContainerProcess | null = null;
  private mountedContents = new Map<string, string>();
  private callbacks: WebContainerRunnerCallbacks;
  private installQueue: Promise<void> = Promise.resolve();

  constructor(callbacks: WebContainerRunnerCallbacks = {}) {
    this.callbacks = callbacks;
  }

  public getStatus(): PreviewStatus {
    return this.status;
  }

  public getUrl(): string | null {
    return this.serverUrl;
  }

  private setStatus(status: PreviewStatus) {
    this.status = status;
    this.callbacks.onStatusChange?.(status);
  }

  public async boot(files?: SnapshotFilesMap): Promise<string> {
    if (this.bootPromise) {
      return this.bootPromise;
    }

    this.bootPromise = this.runBoot(files).finally(() => {
      this.bootPromise = null;
    });
    return this.bootPromise;
  }

  private async runBoot(files?: SnapshotFilesMap): Promise<string> {
    try {
      this.setStatus("booting");
      this.callbacks.onLog?.("Booting in-browser WebContainer runtime...");

      if (!this.container) {
        this.container = await WebContainer.boot();
      }

      const filesToMount = files && Object.keys(files).length > 0 ? files : STARTER_TEMPLATE_FILES;
      const cleanFiles = upgradeLegacyDbTemplate(filterSourceFiles(filesToMount));
      this.mountedContents.clear();
      for (const [filePath, entry] of Object.entries(cleanFiles)) {
        this.mountedContents.set(filePath.replace(/^[./]+/, ""), entry.content);
      }
      const fsTree = toWebContainerFileSystemTree(cleanFiles);

      await this.container.mount(fsTree);
      this.callbacks.onLog?.("Virtual file tree mounted successfully.");

      // Install dependencies if node_modules does not exist
      this.setStatus("installing");
      this.callbacks.onLog?.("Resolving template dependencies...");

      const installProcess = await this.container.spawn("npm", ["install"]);
      installProcess.output.pipeTo(
        new WritableStream({
          write: (data) => {
            this.callbacks.onLog?.(data);
          },
        })
      );

      const installExitCode = await installProcess.exit;
      if (installExitCode !== 0) {
        throw new Error(`npm install failed with exit code ${installExitCode}`);
      }

      this.callbacks.onLog?.("Starting Vite dev server...");
      if (this.devProcess) {
        try {
          this.devProcess.kill();
        } catch {
          // Ignore prior dev process termination errors
        }
        this.devProcess = null;
      }
      this.devProcess = await this.container.spawn("npm", ["run", "dev"]);

      this.devProcess.output.pipeTo(
        new WritableStream({
          write: (data) => {
            this.callbacks.onLog?.(data);
            this.inspectViteOutputForErrors(data);
          },
        })
      );

      return new Promise<string>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error("Timeout waiting for preview dev server to listen on port"));
        }, 60000);

        this.container?.on("server-ready", (_port, url) => {
          clearTimeout(timeout);
          this.serverUrl = url;
          this.setStatus("running");
          this.callbacks.onReady?.(url);
          resolve(url);
        });

        this.container?.on("error", (error) => {
          clearTimeout(timeout);
          this.setStatus("error");
          this.callbacks.onError?.({ message: error.message });
          reject(error);
        });
      });
    } catch (err: unknown) {
      this.setStatus("error");
      const errorObj = err as Error;
      const errPayload: PreviewErrorPayload = {
        message: errorObj?.message || "Failed to boot WebContainer runner",
        stack: errorObj?.stack,
      };
      this.callbacks.onError?.(errPayload);
      throw err;
    }
  }

  public async applyFileUpdates(files: ProjectFile[]): Promise<void> {
    if (this.bootPromise) {
      try {
        await this.bootPromise;
      } catch {
        // Container failed to boot; check container state below
      }
    }
    if (!this.container) {
      throw new Error("WebContainer has not been booted yet.");
    }

    const dependenciesBefore = packageDependencySignature(this.mountedContents.get("package.json"));

    for (const file of files) {
      const cleanPath = file.path.replace(/^[./]+/, "");
      if (this.mountedContents.get(cleanPath) === file.content) {
        continue;
      }
      const segments = cleanPath.split("/");
      if (segments.length > 1) {
        const dir = segments.slice(0, -1).join("/");
        await this.container.fs.mkdir(dir, { recursive: true });
      }

      await this.container.fs.writeFile(cleanPath, file.content);
      this.mountedContents.set(cleanPath, file.content);
      this.callbacks.onLog?.(`Updated virtual file: ${cleanPath}`);
    }

    // The dev server was installed from the package.json it booted with; packages the app
    // adds later only exist after another install.
    const dependenciesAfter = packageDependencySignature(this.mountedContents.get("package.json"));
    if (dependenciesAfter !== null && dependenciesAfter !== dependenciesBefore) {
      await this.reinstallDependencies();
    }
  }

  public async removeFile(path: string): Promise<void> {
    if (!this.container) return;
    const cleanPath = path.replace(/^[./]+/, "");
    try {
      await this.container.fs.rm(cleanPath);
      this.mountedContents.delete(cleanPath);
      this.callbacks.onLog?.(`Deleted virtual file: ${cleanPath}`);
    } catch (err) {
      console.warn("Could not remove file", cleanPath, err);
    }
  }

  /**
   * Runs `npm install` again, one install at a time. The status goes to "installing" and
   * back to "running", which lets the host remount the app so it loads the new packages.
   */
  private reinstallDependencies(): Promise<void> {
    const run = async () => {
      const container = this.container;
      if (!container) return;
      this.setStatus("installing");
      this.callbacks.onLog?.("package.json dependencies changed, running npm install...");
      const installProcess = await container.spawn("npm", ["install"]);
      installProcess.output.pipeTo(
        new WritableStream({
          write: (data) => {
            this.callbacks.onLog?.(data);
          },
        })
      );
      const exitCode = await installProcess.exit;
      if (exitCode !== 0) {
        this.setStatus("error");
        this.callbacks.onError?.({
          message: `npm install failed with exit code ${exitCode} after package.json dependencies changed. Check that every added package name and version exists on npm.`,
          filename: "package.json",
          category: "import",
        });
        return;
      }
      this.setStatus("running");
    };
    this.installQueue = this.installQueue.then(run, run);
    return this.installQueue;
  }

  private inspectViteOutputForErrors(output: string) {
    const cleanOutput = stripAnsiCodes(output);
    if (isViteReloadOutput(cleanOutput)) {
      this.callbacks.onAppReload?.();
    }
    // While npm install rewrites node_modules, Vite's optimizer sees half-written packages.
    // The app remounts fresh after the install, so real errors surface on that load.
    if (this.status === "installing") {
      return;
    }
    if (isFatalViteOutputError(cleanOutput)) {
      const payload = parsePreviewDiagnostic(cleanOutput);
      this.callbacks.onError?.(payload);
    }
  }
}
