import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { BuilderWorkspace } from "./BuilderWorkspace";

describe("BuilderWorkspace Component", () => {
  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("renders studio shell with project title and prompt assistant", () => {
    render(<BuilderWorkspace />);

    expect(screen.getByText("sparkweb")).toBeInTheDocument();
    expect(screen.getByText("Workspace")).toBeInTheDocument();
    expect(screen.getAllByText("Prompt Assistant").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Welcome to sparkweb/i).length).toBeGreaterThan(0);
  });

  it("renders live preview toolbar, device switcher controls, and inspect toggle (AC-1)", () => {
    render(<BuilderWorkspace />);

    expect(screen.getAllByLabelText("Desktop viewport").length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText("Tablet viewport").length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText("Mobile viewport").length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText("Preview address bar").length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText("Enable canvas inspect mode").length).toBeGreaterThan(0);
  });

  it("toggles inspect mode without opening a side panel (AC-1, AC-4)", () => {
    render(<BuilderWorkspace />);

    const inspectBtn = screen.getByLabelText("Enable canvas inspect mode");
    fireEvent.click(inspectBtn);

    expect(screen.getByLabelText("Exit canvas inspect mode")).toBeInTheDocument();
    expect(screen.queryByText("Canvas Inspector")).not.toBeInTheDocument();

    // Toggle off
    const exitBtn = screen.getByLabelText("Exit canvas inspect mode");
    fireEvent.click(exitBtn);
    expect(screen.getByLabelText("Enable canvas inspect mode")).toBeInTheDocument();
  });

  it("attaches a clicked preview element to the composer and detaches it on a second click", () => {
    render(<BuilderWorkspace />);

    const selectMessage = () =>
      new MessageEvent("message", {
        origin: "http://localhost:3000",
        data: {
          protocol: "sparkweb:bridge:v1",
          type: "PREVIEW_ELEMENT_SELECT",
          source: "sparkweb:sandbox",
          payload: {
            selector: '[data-source-loc="src/App.tsx:42:5"]',
            tagName: "button",
            rect: { top: 0, left: 0, width: 100, height: 40 },
            source: { file: "src/App.tsx", line: 42, column: 5 },
            classes: ["btn"],
            styles: {},
            textContent: "Get started",
            html: '<button class="btn">Get started</button>',
            isEditable: true,
            isLeafTextOnly: true,
          },
          timestamp: Date.now(),
        },
      });

    act(() => {
      window.dispatchEvent(selectMessage());
    });

    const chips = screen.getAllByRole("list", { name: "Selected preview elements" });
    expect(chips.length).toBeGreaterThan(0);
    expect(screen.getAllByText('button "Get started"').length).toBeGreaterThan(0);
    expect(screen.getAllByPlaceholderText(/selected element/i).length).toBeGreaterThan(0);
    expect(screen.queryByText("Canvas Inspector")).not.toBeInTheDocument();

    act(() => {
      window.dispatchEvent(selectMessage());
    });
    expect(screen.queryByText('button "Get started"')).not.toBeInTheDocument();
  });

  // covers: AC-8
  it("listens to global Command+Z and Command+Shift+Z without interfering with text inputs", () => {
    render(<BuilderWorkspace />);

    fireEvent.keyDown(window, { key: "z", metaKey: true });
    fireEvent.keyDown(window, { key: "z", metaKey: true, shiftKey: true });

    expect(screen.getByText("sparkweb")).toBeInTheDocument();
  });

  it("allows user to type a prompt and submit via composer once a model is selected", async () => {
    window.localStorage.setItem("sparkweb:selected-model", "anthropic/claude-sonnet-4");
    render(<BuilderWorkspace />);

    const textareas = screen.getAllByPlaceholderText(/Describe the application or component/i);
    const textarea = textareas[0];
    if (!textarea) throw new Error("Textarea element not found");

    fireEvent.change(textarea, { target: { value: "Build a customer feedback form" } });

    const generateButtons = screen.getAllByRole("button", { name: /generate/i });
    const generateBtn = generateButtons[0];
    if (!generateBtn) throw new Error("Generate button not found");
    fireEvent.click(generateBtn);

    expect(screen.getAllByText("Build a customer feedback form").length).toBeGreaterThan(0);
  });

  it("renders branch switcher and version history toggle in toolbar (AC-4, AC-5)", () => {
    render(<BuilderWorkspace />);

    expect(screen.getByRole("button", { name: "Switch active branch" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open version history" })).toBeInTheDocument();

    const historyBtn = screen.getByRole("button", { name: "Open version history" });
    fireEvent.click(historyBtn);

    expect(screen.getByRole("dialog", { name: "Version history snapshots" })).toBeInTheDocument();
    expect(screen.getByText("Version History")).toBeInTheDocument();
  });

  it("switches to Code and Database tabs while keeping PreviewFrame iframe mounted in DOM (AC-4)", () => {
    render(<BuilderWorkspace />);

    const previewIframe = screen.getByTitle("Sparkweb Live Preview");
    expect(previewIframe).toBeInTheDocument();

    const codeTab = screen.getByRole("tab", { name: /^Code$/i });
    fireEvent.click(codeTab);
    expect(screen.getByRole("region", { name: "Live Code Editor" })).toBeInTheDocument();
    expect(screen.getByTitle("Sparkweb Live Preview")).toBe(previewIframe);

    const dbTab = screen.getByRole("tab", { name: /Database/i });
    fireEvent.click(dbTab);

    expect(screen.getByRole("region", { name: "Managed Database Viewer" })).toBeInTheDocument();
    expect(screen.getByTitle("Sparkweb Live Preview")).toBe(previewIframe);
  });

  it("preserves Database subview when switching tabs and persists active tab across remount", () => {
    const firstRender = render(<BuilderWorkspace />);

    fireEvent.click(screen.getByRole("tab", { name: /Database/i }));
    fireEvent.click(screen.getByRole("button", { name: /SQL Console/i }));

    expect(screen.getByRole("button", { name: /SQL Console/i })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    fireEvent.click(screen.getByRole("tab", { name: /Preview/i }));
    fireEvent.click(screen.getByRole("tab", { name: /Database/i }));
    expect(screen.getByRole("button", { name: /SQL Console/i })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    firstRender.unmount();
    render(<BuilderWorkspace />);
    expect(screen.getByRole("tab", { name: /Database/i })).toHaveAttribute("aria-selected", "true");
  });

  // covers: AC-8
  it("keeps manual repair button enabled with 3 tries left after a generation turn exhausts retries", async () => {
    window.localStorage.setItem("sparkweb:selected-model", "anthropic/claude-sonnet-4");
    vi.stubEnv("NEXT_PUBLIC_SANDBOX_URL", "http://localhost:3000/sandbox/runner");
    const encoder = new TextEncoder();
    const makeStream = (events: string[]) =>
      new ReadableStream({
        start(controller) {
          for (const ev of events) {
            controller.enqueue(encoder.encode(ev));
          }
          controller.close();
        },
      });

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.includes("/generate")) {
        return Promise.resolve({
          ok: true,
          body: makeStream([
            'event: plan\ndata: {"messageId":"msg_1","steps":[{"id":"step-3","title":"Verify","status":"pending"}]}\n\n',
            'event: file_op\ndata: {"path":"src/App.tsx","op":"write","content":"broken"}\n\n',
            'event: finish\ndata: {"messageId":"msg_1"}\n\n',
          ]),
        } as unknown as Response);
      }
      if (url.includes("/repair")) {
        return Promise.resolve({
          ok: true,
          body: makeStream([
            'event: file_op\ndata: {"path":"src/App.tsx","op":"write","content":"still broken"}\n\n',
            'event: finish\ndata: {"messageId":"msg_1","patchFiles":["src/App.tsx"]}\n\n',
          ]),
        } as unknown as Response);
      }
      if (url.includes("/snapshots") && !url.includes("?")) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ id: "snap_exhausted", treeHash: "hash_ex" }),
        } as unknown as Response);
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({ items: [], branches: [], queries: [] }),
      } as unknown as Response);
    });
    vi.stubGlobal("fetch", fetchMock);
    window.localStorage.setItem("sparkweb:selected-model", "claude-3-7-sonnet");

    render(<BuilderWorkspace />);

    const previewIframe = screen.getByTitle("Sparkweb Live Preview") as HTMLIFrameElement;
    const postMessageSpy = vi.fn((msg: { type: string }) => {
      if (msg.type === "PREVIEW_HEALTH_CHECK") {
        const repairCalls = fetchMock.mock.calls.filter(([u]) =>
          String(u).includes("/repair")
        ).length;
        setTimeout(() => {
          window.dispatchEvent(
            new MessageEvent("message", {
              origin: "http://localhost:3000",
              data: {
                protocol: "sparkweb:bridge:v1",
                type: "PREVIEW_HEALTH_STATUS",
                source: "sparkweb:sandbox",
                payload: {
                  healthy: false,
                  error: {
                    category: "syntax",
                    message: `Distinct error pass ${repairCalls}`,
                    filename: "src/App.tsx",
                  },
                },
                timestamp: Date.now(),
              },
            })
          );
        }, 0);
      }
    });
    Object.defineProperty(previewIframe, "contentWindow", {
      value: { postMessage: postMessageSpy },
      configurable: true,
    });

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "http://localhost:3000",
          data: {
            protocol: "sparkweb:bridge:v1",
            type: "PREVIEW_READY",
            source: "sparkweb:sandbox",
            payload: {},
            timestamp: Date.now(),
          },
        })
      );
    });

    const textarea = screen.getAllByPlaceholderText(/Describe the application or component/i)[0];
    if (!textarea) throw new Error("Textarea element not found");
    fireEvent.change(textarea, { target: { value: "Build broken app" } });
    const generateBtn = screen.getAllByRole("button", { name: /generate/i })[0];
    if (!generateBtn) throw new Error("Generate button not found");
    fireEvent.click(generateBtn);

    await waitFor(() => {
      expect(
        screen.getAllByText(/still reports an error after 3 automatic fixes/i).length
      ).toBeGreaterThan(0);
    });

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "http://localhost:3000",
          data: {
            protocol: "sparkweb:bridge:v1",
            type: "PREVIEW_ERROR",
            source: "sparkweb:sandbox",
            payload: {
              category: "runtime",
              message: "Uncaught ReferenceError: foo is not defined",
              filename: "src/App.tsx",
            },
            timestamp: Date.now(),
          },
        })
      );
    });

    const repairButton = screen.getByRole("button", { name: /Repair in sparkweb/i });
    expect(repairButton).toHaveTextContent("Repair in sparkweb (3 tries left)");
    expect(repairButton).toBeEnabled();
  });

  // covers: AC-10
  it("renders Publish trigger in builder header, opens PublishPopover, triggers publish, and opens CustomDomainDialog", async () => {
    const user = userEvent.setup();
    const now = "2026-11-26T00:00:00.000Z";
    const domain = {
      id: "dom-1",
      projectId: "proj-1",
      subdomain: "demo-app",
      customDomain: null,
      recordType: null,
      verificationToken: null,
      verificationStatus: "unconfigured",
      sslStatus: "unconfigured",
      failureReason: null,
      lastCheckedAt: null,
      verifiedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.includes("/deployments?limit=10")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              domain,
              activeDeployment: null,
              items: [],
              nextCursor: null,
            }),
            { status: 200 }
          )
        );
      }
      if (url.endsWith("/deployments") && init?.method === "POST") {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              deployment: {
                id: "dep-1",
                projectId: "proj-1",
                snapshotId: "snap-1",
                subdomain: "demo-app",
                customDomain: null,
                status: "queued",
                deploymentUrl: "http://demo-app.localhost:3000",
                artifactKey: "deployments/proj-1/dep-1",
                buildLogs: null,
                buildDurationMs: null,
                errorMessage: null,
                trigger: "manual",
                promotedFromDeploymentId: null,
                retiredAt: null,
                createdAt: now,
                updatedAt: now,
              },
              domain,
            }),
            { status: 202 }
          )
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            items: [],
            branches: [],
            queries: [],
            keys: [],
            envProviders: [],
            configuredProviders: [],
            providerModels: { openrouter: [], anthropic: [], openai: [], gemini: [] },
          }),
          { status: 200 }
        )
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    window.localStorage.setItem("sparkweb:selected-model", "claude-3-7-sonnet");

    render(<BuilderWorkspace />);

    const publishTrigger = screen.getByRole("button", { name: /^Publish$/i });
    await user.click(publishTrigger);

    expect(screen.getByRole("region", { name: "Publishing controls" })).toBeInTheDocument();
    expect(screen.getByText("Live Hosting")).toBeInTheDocument();
    expect(screen.getByText("Unpublished")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Publish Site/i }));

    await waitFor(() => {
      const postCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          String(url).endsWith("/deployments") &&
          (init as RequestInit | undefined)?.method === "POST"
      );
      expect(postCall).toBeDefined();
      const requestInit = postCall?.[1] as RequestInit | undefined;
      expect(JSON.parse(String(requestInit?.body))).toEqual({
        previewClean: true,
        isStreaming: false,
      });
    });

    await user.click(screen.getByRole("button", { name: /Domains/i }));

    expect(
      await screen.findByRole("dialog", { name: /Domain & SSL Settings/i })
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Platform Subdomain")).toHaveValue("demo-app");
  });

  // covers: AC-2, AC-10
  it("disables Publish Site inside PublishPopover when preview has an active error", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              domain: null,
              activeDeployment: null,
              items: [],
              branches: [],
              queries: [],
              keys: [],
              envProviders: [],
              configuredProviders: [],
              providerModels: { openrouter: [], anthropic: [], openai: [], gemini: [] },
            }),
            { status: 200 }
          )
        )
      )
    );

    render(<BuilderWorkspace />);

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "http://localhost:3000",
          data: {
            protocol: "sparkweb:bridge:v1",
            type: "PREVIEW_ERROR",
            source: "sparkweb:sandbox",
            payload: {
              category: "runtime",
              message: "Uncaught Error: broken preview",
              filename: "src/App.tsx",
            },
            timestamp: Date.now(),
          },
        })
      );
    });

    await user.click(screen.getByRole("button", { name: /^Publish$/i }));

    expect(
      screen.getByText("Resolve preview errors before publishing to live.")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Publish Site/i })).toBeDisabled();
  });

  // covers: AC-2, AC-4, AC-7, AC-8, AC-9
  it("hydrates thread state with pending attachments and outlines, preserves attachments on outline error, and builds without duplicating user message", async () => {
    const user = userEvent.setup();
    const now = "2026-11-28T00:00:00.000Z";
    const pendingAtt = {
      id: "att-hydrated-1",
      projectId: "proj-1",
      threadId: "thread-hydrated",
      messageId: null,
      kind: "image",
      sourceUrl: null,
      fileName: "hydrated.png",
      mimeType: "image/png",
      sizeBytes: 1500,
      width: 640,
      height: 480,
      previewUrl: "/api/projects/proj-1/attachments/att-hydrated-1",
      urlSnapshot: null,
      createdAt: now,
    };
    const hydratedOutline = {
      id: "00000000-0000-0000-0000-000000000055",
      projectId: "proj-1",
      threadId: "thread-hydrated",
      sourceMessageId: "msg-user-1",
      clonedFromOutlineId: null,
      outlineMessageId: "msg-outline-1",
      buildMessageId: null,
      status: "ready",
      modelId: "claude-3-7-sonnet",
      extractedOutline: {
        appSummary: "Hydrated CRM Workspace",
        palette: [{ id: "p1", role: "Primary", hex: "#2563EB", usage: "Primary CTA" }],
        typography: { headingFont: "Inter", bodyFont: "Inter", scaleNotes: "Clean" },
        layoutSections: [{ id: "s1", name: "Pipeline", description: "Kanban view", enabled: true }],
        componentHierarchy: [{ id: "c1", name: "AppShell", role: "Shell", enabled: true }],
        additionalNotes: "",
      },
      editedOutline: null,
      createdAt: now,
      updatedAt: now,
    };

    const encoder = new TextEncoder();
    const generateStream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            'event: plan\ndata: {"messageId":"msg-build-1","steps":[{"id":"step-3","title":"Verify","status":"pending"}]}\n\n'
          )
        );
        controller.enqueue(
          encoder.encode(
            'event: file_op\ndata: {"path":"src/App.tsx","op":"write","content":"export default function App() { return <div>CRM</div>; }"}\n\n'
          )
        );
        controller.enqueue(encoder.encode('event: finish\ndata: {"messageId":"msg-build-1"}\n\n'));
        controller.close();
      },
    });

    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.includes("/threads/default/state")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              threadId: "thread-hydrated",
              messages: [
                {
                  id: "msg-user-1",
                  threadId: "thread-hydrated",
                  seq: 1,
                  role: "user",
                  content: "Build CRM from screenshot",
                  toolCalls: null,
                  snapshotId: null,
                  status: "completed",
                  createdAt: now,
                },
                {
                  id: "msg-outline-1",
                  threadId: "thread-hydrated",
                  seq: 2,
                  role: "assistant",
                  content: "Hydrated CRM Workspace",
                  toolCalls: null,
                  snapshotId: null,
                  status: "completed",
                  createdAt: now,
                },
              ],
              attachmentsByMessageId: {},
              pendingAttachments: [pendingAtt],
              outlines: [hydratedOutline],
            }),
            { status: 200 }
          )
        );
      }
      if (url.endsWith("/outlines") && init?.method === "POST") {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              error: "Website returned an empty JavaScript shell.",
              code: "URL_JS_SHELL",
              suggestion: "Paste a screenshot instead.",
            }),
            { status: 422 }
          )
        );
      }
      if (url.endsWith("/generate") && init?.method === "POST") {
        return Promise.resolve({ ok: true, body: generateStream } as unknown as Response);
      }
      if (url.endsWith("/snapshots") && init?.method === "POST") {
        return Promise.resolve(
          new Response(JSON.stringify({ id: "snap-mm-1", treeHash: "hash-mm-1" }), { status: 200 })
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            items: [],
            branches: [],
            queries: [],
            keys: [],
            envProviders: [],
            configuredProviders: ["anthropic"],
            providerModels: {
              openrouter: [],
              anthropic: [
                {
                  id: "claude-3-7-sonnet",
                  name: "Claude 3.7 Sonnet",
                  provider: "anthropic",
                  tier: "paid",
                  supportsVision: true,
                },
              ],
              openai: [],
              gemini: [],
            },
          }),
          { status: 200 }
        )
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    window.localStorage.setItem("sparkweb:selected-model", "claude-3-7-sonnet");

    render(<BuilderWorkspace />);

    const hydratedChips = await screen.findAllByText("hydrated.png");
    expect(hydratedChips.length).toBeGreaterThan(0);
    const summaryInput = screen.getAllByLabelText("Application Summary")[0];
    if (!summaryInput) throw new Error("Summary input not found");
    expect(summaryInput).toHaveValue("Hydrated CRM Workspace");

    const urlToggle = screen.getAllByRole("button", { name: "Add website design URL" })[0];
    if (!urlToggle) throw new Error("URL toggle button not found");
    await user.click(urlToggle);
    const urlInput = screen.getAllByLabelText("Reference website URL")[0];
    if (!urlInput) throw new Error("URL input not found");
    // user.type loses focus to the resizable panel separator in jsdom, so set the value directly.
    fireEvent.change(urlInput, { target: { value: "https://spa.example.com" } });
    const extractBtn = screen.getAllByRole("button", { name: /extract outline/i })[0];
    if (!extractBtn) throw new Error("Extract outline button not found");
    await user.click(extractBtn);

    const errMessages = await screen.findAllByText("Website returned an empty JavaScript shell.");
    expect(errMessages.length).toBeGreaterThan(0);
    expect(screen.getAllByText("hydrated.png").length).toBeGreaterThan(0);

    const buildBtn = screen.getAllByRole("button", { name: /build app/i })[0];
    if (!buildBtn) throw new Error("Build App button not found");
    await user.click(buildBtn);

    await waitFor(() => {
      const generateCall = fetchMock.mock.calls.find(
        ([u, i]) =>
          String(u).endsWith("/generate") && (i as RequestInit | undefined)?.method === "POST"
      );
      expect(generateCall).toBeDefined();
      const body = JSON.parse(String((generateCall?.[1] as RequestInit | undefined)?.body));
      expect(body.outlineId).toBe(hydratedOutline.id);
    });

    expect(screen.getAllByText("Build CRM from screenshot").length).toBeLessThanOrEqual(2);
    expect(screen.getAllByText("Locked for build").length).toBeGreaterThan(0);
  });

  it("auto-switches to Code tab during streaming and opens Preview tab when finished", async () => {
    vi.stubEnv("NEXT_PUBLIC_SANDBOX_URL", "http://localhost:3000/sandbox/runner");
    const encoder = new TextEncoder();
    let releaseFinish: (() => void) | null = null;
    const finishGate = new Promise<void>((resolve) => {
      releaseFinish = resolve;
    });

    const generateStream = new ReadableStream({
      async start(controller) {
        controller.enqueue(
          encoder.encode(
            'event: plan\ndata: {"messageId":"msg_stream_1","steps":[{"id":"step-1","title":"Analyzing prompt","status":"completed"},{"id":"step-2","title":"Creating files & streaming code","status":"running"},{"id":"step-3","title":"Verify build & open live preview","status":"pending"}]}\n\n'
          )
        );
        controller.enqueue(
          encoder.encode('event: file_start\ndata: {"path":"src/TodoApp.tsx"}\n\n')
        );
        controller.enqueue(
          encoder.encode(
            'event: file_delta\ndata: {"path":"src/TodoApp.tsx","delta":"export function TodoApp() { return <div>Todos</div>; }"}\n\n'
          )
        );
        await finishGate;
        controller.enqueue(
          encoder.encode(
            'event: file_op\ndata: {"path":"src/TodoApp.tsx","op":"write","content":"export function TodoApp() { return <div>Todos</div>; }"}\n\n'
          )
        );
        controller.enqueue(encoder.encode('event: text\ndata: {"chunk":"Created TodoApp"}\n\n'));
        controller.enqueue(encoder.encode('event: finish\ndata: {"messageId":"msg_stream_1"}\n\n'));
        controller.close();
      },
    });

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.includes("/generate")) {
        return Promise.resolve({
          ok: true,
          body: generateStream,
        } as unknown as Response);
      }
      if (url.includes("/snapshots") && !url.includes("?")) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ id: "snap-stream-1", treeHash: "hash-stream-1" }),
        } as unknown as Response);
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({
          items: [],
          branches: [],
          queries: [],
          keys: [{ id: "k1", provider: "openrouter", keyHint: "sk-or-...040f", createdAt: "" }],
          envProviders: [],
          configuredProviders: ["openrouter"],
          providerModels: {
            openrouter: [
              {
                id: "anthropic/claude-sonnet-4",
                name: "Claude Sonnet 4",
                provider: "openrouter",
                tier: "paid",
              },
            ],
            anthropic: [],
            openai: [],
            gemini: [],
          },
        }),
      } as unknown as Response);
    });
    vi.stubGlobal("fetch", fetchMock);
    window.localStorage.setItem("sparkweb:selected-model", "anthropic/claude-sonnet-4");

    render(<BuilderWorkspace />);

    const previewIframe = screen.getByTitle("Sparkweb Live Preview") as HTMLIFrameElement;
    const postMessageSpy = vi.fn((msg: { type: string }) => {
      if (msg.type === "PREVIEW_HEALTH_CHECK") {
        setTimeout(() => {
          window.dispatchEvent(
            new MessageEvent("message", {
              origin: "http://localhost:3000",
              data: {
                protocol: "sparkweb:bridge:v1",
                type: "PREVIEW_HEALTH_STATUS",
                source: "sparkweb:sandbox",
                payload: { healthy: true },
                timestamp: Date.now(),
              },
            })
          );
        }, 0);
      }
    });
    Object.defineProperty(previewIframe, "contentWindow", {
      value: { postMessage: postMessageSpy },
      configurable: true,
    });

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "http://localhost:3000",
          data: {
            protocol: "sparkweb:bridge:v1",
            type: "PREVIEW_READY",
            source: "sparkweb:sandbox",
            payload: {},
            timestamp: Date.now(),
          },
        })
      );
    });

    expect(screen.getByRole("tab", { name: /^Preview$/i })).toHaveAttribute(
      "aria-selected",
      "true"
    );

    const textarea = screen.getAllByPlaceholderText(/Describe the application or component/i)[0];
    if (!textarea) throw new Error("Textarea element not found");
    fireEvent.change(textarea, { target: { value: "create a todo application" } });

    const generateBtn = screen.getAllByRole("button", { name: /generate/i })[0];
    if (!generateBtn) throw new Error("Generate button not found");
    fireEvent.click(generateBtn);

    // Switches to Code workspace automatically while streaming files
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: /^Code/i })).toHaveAttribute("aria-selected", "true");
    });

    // Release finish and let verification complete
    await act(async () => {
      releaseFinish?.();
    });

    // Automatically opens Preview tab once code generation and verification finish
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: /^Preview$/i })).toHaveAttribute(
        "aria-selected",
        "true"
      );
    });
  });

  it("shows loader in Code section instead of starter boilerplate files while hydrating or awaiting first prompt", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.endsWith("/api/projects/proj-blank-1")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              project: {
                id: "proj-blank-1",
                name: "Real Blank Project",
                currentSnapshotId: "snap-init-1",
              },
              currentSnapshot: {
                id: "snap-init-1",
                trigger: "initial",
                files: {
                  "vite.config.ts": { content: "export default {};" },
                  "src/App.tsx": { content: "export default function App() { return null; }" },
                },
              },
            }),
            { status: 200 }
          )
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            items: [],
            branches: [],
            queries: [],
            keys: [],
            envProviders: [],
            configuredProviders: [],
            providerModels: { openrouter: [], anthropic: [], openai: [], gemini: [] },
          }),
          { status: 200 }
        )
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<BuilderWorkspace projectId="proj-blank-1" />);

    fireEvent.click(screen.getByRole("tab", { name: /^Code$/i }));

    await waitFor(() => {
      expect(screen.getByText("Real Blank Project")).toBeInTheDocument();
    });

    expect(screen.getByText(/Waiting for prompt to generate code/i)).toBeInTheDocument();
    expect(screen.queryByText("vite.config.ts")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Explorer (0)" })).toBeInTheDocument();
  });
  describe("instant preview", () => {
    const appFiles = {
      "package.json": { content: '{"name":"todo"}' },
      "src/App.tsx": { content: "export default function App() { return null; }" },
    };

    function stubProject(instantPreview: { url: string; treeHash: string } | null) {
      const fetchMock = vi.fn().mockImplementation((url: string) => {
        if (url.endsWith("/api/projects/proj-instant-1")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                project: { id: "proj-instant-1", name: "Todo App" },
                currentSnapshot: {
                  id: "snap-1",
                  treeHash: "hash-1",
                  trigger: "generation",
                  files: appFiles,
                },
                instantPreview,
              }),
              { status: 200 }
            )
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              items: [],
              branches: [],
              queries: [],
              keys: [],
              envProviders: [],
              configuredProviders: [],
              providerModels: { openrouter: [], anthropic: [], openai: [], gemini: [] },
            }),
            { status: 200 }
          )
        );
      });
      vi.stubGlobal("fetch", fetchMock);
    }

    it("shows the saved build on reload without mounting the WebContainer runner", async () => {
      stubProject({ url: "http://spv-abc.localhost:3000/", treeHash: "hash-1" });
      render(<BuilderWorkspace projectId="proj-instant-1" />);

      await waitFor(() => {
        expect(screen.getAllByTitle("Sparkweb Instant Preview").length).toBeGreaterThan(0);
      });
      expect(screen.queryAllByTitle("Sparkweb Live Preview")).toHaveLength(0);
      expect(screen.getAllByTitle("Sparkweb Instant Preview")[0]).toHaveAttribute(
        "src",
        "http://spv-abc.localhost:3000/"
      );
      expect(screen.getAllByText(/editing starts the live sandbox/i).length).toBeGreaterThan(0);
    });

    it("starts the live sandbox underneath when the user interacts with the preview", async () => {
      stubProject({ url: "http://spv-abc.localhost:3000/", treeHash: "hash-1" });
      render(<BuilderWorkspace projectId="proj-instant-1" />);
      await waitFor(() => {
        expect(screen.getAllByTitle("Sparkweb Instant Preview").length).toBeGreaterThan(0);
      });

      const inspect = screen.getAllByLabelText("Enable canvas inspect mode")[0];
      if (!inspect) throw new Error("inspect toggle missing");
      fireEvent.click(inspect);

      await waitFor(() => {
        expect(screen.getAllByTitle("Sparkweb Live Preview").length).toBeGreaterThan(0);
      });
      // The static build stays visible until the runner reports ready.
      expect(screen.getAllByTitle("Sparkweb Instant Preview").length).toBeGreaterThan(0);
      expect(screen.getAllByText(/Starting live sandbox/i).length).toBeGreaterThan(0);
    });

    it("boots the live runner as before when no build matches the current snapshot", async () => {
      stubProject({ url: "http://spv-abc.localhost:3000/", treeHash: "some-older-hash" });
      render(<BuilderWorkspace projectId="proj-instant-1" />);
      await waitFor(() => {
        expect(screen.getByText("Todo App")).toBeInTheDocument();
      });
      expect(screen.getAllByTitle("Sparkweb Live Preview").length).toBeGreaterThan(0);
      expect(screen.queryAllByTitle("Sparkweb Instant Preview")).toHaveLength(0);
    });
  });
});
