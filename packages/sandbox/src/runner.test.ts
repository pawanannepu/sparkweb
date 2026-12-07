import { beforeEach, describe, expect, it, vi } from "vitest";
import { WebContainerRunner } from "./runner";

// Mock @webcontainer/api
const mockMount = vi.fn();
const mockSpawn = vi.fn();
const mockMkdir = vi.fn();
const mockWriteFile = vi.fn();
const mockRm = vi.fn();
const mockOn = vi.fn();

const mockContainer = {
  mount: mockMount,
  spawn: mockSpawn,
  fs: {
    mkdir: mockMkdir,
    writeFile: mockWriteFile,
    rm: mockRm,
  },
  on: mockOn,
};

vi.mock("@webcontainer/api", () => ({
  WebContainer: {
    boot: vi.fn(async () => mockContainer),
  },
}));

describe("WebContainerRunner", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // covers: AC-3
  it("initializes with idle status and null url", () => {
    // Arrange & Act
    const runner = new WebContainerRunner();

    // Assert
    expect(runner.getStatus()).toBe("idle");
    expect(runner.getUrl()).toBeNull();
  });

  // covers: AC-4
  it("throws when applyFileUpdates is called before container is booted", async () => {
    // Arrange
    const runner = new WebContainerRunner();

    // Act & Assert
    await expect(
      runner.applyFileUpdates([{ path: "src/App.tsx", content: "export default () => {}" }])
    ).rejects.toThrow("WebContainer has not been booted yet.");
  });

  // covers: AC-4
  it("writes files and creates parent directories when container is booted", async () => {
    // Arrange
    const onLog = vi.fn();
    const runner = new WebContainerRunner({ onLog });

    // Boot container using mocked spawn process
    const mockInstallProcess = {
      output: new ReadableStream({
        start(controller) {
          controller.close();
        },
      }),
      exit: Promise.resolve(0),
    };
    const mockDevProcess = {
      output: new ReadableStream({
        start(controller) {
          controller.close();
        },
      }),
    };

    mockSpawn.mockResolvedValueOnce(mockInstallProcess).mockResolvedValueOnce(mockDevProcess);

    mockOn.mockImplementation((event: string, callback: (...args: unknown[]) => void) => {
      if (event === "server-ready") {
        setTimeout(() => callback(3000, "http://localhost:3000"), 10);
      }
    });

    await runner.boot();

    // Act
    await runner.applyFileUpdates([
      { path: "src/components/Header.tsx", content: "export const Header = () => null;" },
      { path: "index.html", content: "<!DOCTYPE html>" },
    ]);

    // Assert
    expect(mockMkdir).toHaveBeenCalledWith("src/components", { recursive: true });
    expect(mockWriteFile).toHaveBeenCalledWith(
      "src/components/Header.tsx",
      "export const Header = () => null;"
    );
    expect(mockWriteFile).toHaveBeenCalledWith("index.html", "<!DOCTYPE html>");
    expect(onLog).toHaveBeenCalledWith("Updated virtual file: src/components/Header.tsx");
  });

  // covers: AC-4
  it("removes virtual file via removeFile", async () => {
    // Arrange
    const onLog = vi.fn();
    const runner = new WebContainerRunner({ onLog });

    const mockInstallProcess = {
      output: new ReadableStream({ start: (c) => c.close() }),
      exit: Promise.resolve(0),
    };
    const mockDevProcess = {
      output: new ReadableStream({ start: (c) => c.close() }),
    };

    mockSpawn.mockResolvedValueOnce(mockInstallProcess).mockResolvedValueOnce(mockDevProcess);

    mockOn.mockImplementation((event: string, callback: (...args: unknown[]) => void) => {
      if (event === "server-ready") {
        setTimeout(() => callback(3000, "http://localhost:3000"), 10);
      }
    });

    await runner.boot();

    // Act
    await runner.removeFile("src/old.ts");

    // Assert
    expect(mockRm).toHaveBeenCalledWith("src/old.ts");
    expect(onLog).toHaveBeenCalledWith("Deleted virtual file: src/old.ts");
  });

  // covers: AC-8
  it("emits onError callback when container fails to boot", async () => {
    // Arrange
    const onError = vi.fn();
    const runner = new WebContainerRunner({ onError });

    const mockInstallProcess = {
      output: new ReadableStream({ start: (c) => c.close() }),
      exit: Promise.resolve(1), // npm install error
    };

    mockSpawn.mockResolvedValueOnce(mockInstallProcess);

    // Act & Assert
    await expect(runner.boot()).rejects.toThrow("npm install failed with exit code 1");
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "npm install failed with exit code 1",
      })
    );
    expect(runner.getStatus()).toBe("error");
  });

  it("ignores transient Vite dep-scan server restart notices and skips unchanged writes", async () => {
    const onError = vi.fn();
    const runner = new WebContainerRunner({ onError });

    const mockInstallProcess = {
      output: new ReadableStream({ start: (c) => c.close() }),
      exit: Promise.resolve(0),
    };
    const mockDevProcess = {
      output: new ReadableStream({
        start(controller) {
          controller.enqueue(
            "\x1b[31m✘ [ERROR] The server is being restarted or closed. Request is outdated [plugin vite:dep-scan]\x1b[39m\n"
          );
          controller.close();
        },
      }),
    };

    mockSpawn.mockResolvedValueOnce(mockInstallProcess).mockResolvedValueOnce(mockDevProcess);
    mockOn.mockImplementation((event: string, callback: (...args: unknown[]) => void) => {
      if (event === "server-ready") {
        setTimeout(() => callback(5173, "http://localhost:5173"), 10);
      }
    });

    await runner.boot({
      "src/App.tsx": { content: "export default function App() { return <div>Hi</div>; }" },
    });

    expect(onError).not.toHaveBeenCalled();

    // Unchanged file write should be skipped to prevent triggering extra Vite restarts
    await runner.applyFileUpdates([
      {
        path: "src/App.tsx",
        content: "export default function App() { return <div>Hi</div>; }",
      },
    ]);
    expect(mockWriteFile).not.toHaveBeenCalled();
  });

  async function bootWithDevOutput(
    runner: WebContainerRunner,
    devOutput: string[],
    files: Record<string, { content: string }>
  ) {
    const closedProcess = () => ({
      output: new ReadableStream({ start: (c) => c.close() }),
      exit: Promise.resolve(0),
    });
    mockSpawn.mockResolvedValueOnce(closedProcess()).mockResolvedValueOnce({
      output: new ReadableStream({
        start(controller) {
          for (const line of devOutput) controller.enqueue(line);
          controller.close();
        },
      }),
    });
    mockOn.mockImplementation((event: string, callback: (...args: unknown[]) => void) => {
      if (event === "server-ready") setTimeout(() => callback(5173, "http://localhost:5173"), 10);
    });
    await runner.boot(files);
  }

  const basePkg = JSON.stringify({ dependencies: { react: "^19.0.0" } });

  it("reinstalls dependencies when a write changes package.json dependencies", async () => {
    const statuses: string[] = [];
    const runner = new WebContainerRunner({ onStatusChange: (s) => statuses.push(s) });
    await bootWithDevOutput(runner, [], { "package.json": { content: basePkg } });
    const spawnsAfterBoot = mockSpawn.mock.calls.length;
    statuses.length = 0;

    mockSpawn.mockResolvedValueOnce({
      output: new ReadableStream({ start: (c) => c.close() }),
      exit: Promise.resolve(0),
    });
    await runner.applyFileUpdates([
      {
        path: "package.json",
        content: JSON.stringify({ dependencies: { react: "^19.0.0", "date-fns": "^4.1.0" } }),
      },
    ]);

    expect(mockSpawn.mock.calls.slice(spawnsAfterBoot)).toEqual([["npm", ["install"]]]);
    expect(statuses).toEqual(["installing", "running"]);
  });

  it("does not reinstall when package.json changes without touching dependencies", async () => {
    const runner = new WebContainerRunner();
    await bootWithDevOutput(runner, [], { "package.json": { content: basePkg } });
    const spawnsAfterBoot = mockSpawn.mock.calls.length;

    await runner.applyFileUpdates([
      {
        path: "package.json",
        content: JSON.stringify({ name: "renamed", dependencies: { react: "^19.0.0" } }),
      },
    ]);

    expect(mockSpawn.mock.calls.length).toBe(spawnsAfterBoot);
  });

  it("reports a failed reinstall as a preview error", async () => {
    const onError = vi.fn();
    const runner = new WebContainerRunner({ onError });
    await bootWithDevOutput(runner, [], { "package.json": { content: basePkg } });

    mockSpawn.mockResolvedValueOnce({
      output: new ReadableStream({ start: (c) => c.close() }),
      exit: Promise.resolve(1),
    });
    await runner.applyFileUpdates([
      {
        path: "package.json",
        content: JSON.stringify({ dependencies: { "not-a-real-pkg": "^9.9.9" } }),
      },
    ]);

    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining("npm install failed") })
    );
    expect(runner.getStatus()).toBe("error");
  });

  it("signals an app reload when Vite reloads the page after optimizing dependencies", async () => {
    const onAppReload = vi.fn();
    const runner = new WebContainerRunner({ onAppReload });
    await bootWithDevOutput(
      runner,
      [
        "\x1b[32m7:43:24 PM [vite] (client) ✨ new dependencies optimized: react-dom/client\x1b[39m\n",
        "7:43:24 PM [vite] (client) ✨ optimized dependencies changed. reloading\n",
        "7:43:23 PM [vite] (client) page reload src/index.html\n",
      ],
      { "src/App.tsx": { content: "export default 1" } }
    );
    await new Promise((r) => setTimeout(r, 0));

    expect(onAppReload).toHaveBeenCalledTimes(2);
  });

  it("ignores Vite dependency errors printed while a reinstall rewrites node_modules", async () => {
    const onError = vi.fn();
    const runner = new WebContainerRunner({ onError });
    let devOutput: ReadableStreamDefaultController<string> | undefined;
    mockSpawn
      .mockResolvedValueOnce({
        output: new ReadableStream({ start: (c) => c.close() }),
        exit: Promise.resolve(0),
      })
      .mockResolvedValueOnce({
        output: new ReadableStream<string>({
          start: (c) => {
            devOutput = c;
          },
        }),
      });
    mockOn.mockImplementation((event: string, callback: (...args: unknown[]) => void) => {
      if (event === "server-ready") setTimeout(() => callback(5173, "http://localhost:5173"), 10);
    });
    await runner.boot({ "package.json": { content: basePkg } });

    let finishInstall: (code: number) => void = () => {};
    mockSpawn.mockResolvedValueOnce({
      output: new ReadableStream({ start: (c) => c.close() }),
      exit: new Promise<number>((resolve) => {
        finishInstall = resolve;
      }),
    });
    const writing = runner.applyFileUpdates([
      { path: "package.json", content: JSON.stringify({ dependencies: { "date-fns": "^4.1.0" } }) },
    ]);
    await new Promise((r) => setTimeout(r, 0));
    expect(runner.getStatus()).toBe("installing");

    devOutput?.enqueue(
      "7:51:22 PM [vite] (client) error while updating dependencies:\nError: ENOENT: no such file or directory, open '/home/x/node_modules/lucide-react/dist/esm/lucide-react.js'\n"
    );
    await new Promise((r) => setTimeout(r, 0));
    finishInstall(0);
    await writing;

    expect(onError).not.toHaveBeenCalled();
    expect(runner.getStatus()).toBe("running");
  });
});
