/**
 * Hands a prompt from one page to a project workspace without putting it in the URL,
 * so prompts of any length survive the full-document navigation into /projects/:id.
 */
const keyFor = (projectId: string): string => `sparkweb:pending-prompt:${projectId}`;

export function stashPendingPrompt(projectId: string, prompt: string): void {
  try {
    window.sessionStorage.setItem(keyFor(projectId), prompt);
  } catch {
    // Storage unavailable (private mode, quota): the workspace simply opens without a prompt.
  }
}

/** Reads and clears the stashed prompt for a project, so it auto-runs at most once. */
export function takePendingPrompt(projectId: string): string | null {
  try {
    const key = keyFor(projectId);
    const prompt = window.sessionStorage.getItem(key);
    if (prompt !== null) window.sessionStorage.removeItem(key);
    return prompt;
  } catch {
    return null;
  }
}
