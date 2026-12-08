import {
  type DatabaseClient,
  db,
  getPublishedTemplateBySlug,
  markTemplatePreviewStatus,
  NotFoundError,
} from "@spark/db";
import type { TemplatePreviewStatus } from "@spark/shared";
import { runIsolatedViteBuild } from "@/lib/publishing/build-runner";
import { getArtifactStore } from "@/lib/publishing/deploy-service";
import type { ArtifactStore, BuildRunnerOptions } from "@/lib/publishing/types";

export interface TemplatePreviewBuildOutcome {
  previewStatus: TemplatePreviewStatus;
  previewArtifactKey: string | null;
  errorMessage?: string;
}

const globalForTemplateBuild = globalThis as unknown as {
  sparkTemplatePreviewBuilds?: Map<string, Promise<TemplatePreviewBuildOutcome>>;
};

function getInFlightBuildMap(): Map<string, Promise<TemplatePreviewBuildOutcome>> {
  if (!globalForTemplateBuild.sparkTemplatePreviewBuilds) {
    globalForTemplateBuild.sparkTemplatePreviewBuilds = new Map();
  }
  return globalForTemplateBuild.sparkTemplatePreviewBuilds;
}

export function getTemplateArtifactPrefix(slug: string, sourceChecksum: string): string {
  return `templates/${slug}/${sourceChecksum}`;
}

export async function ensureTemplatePreviewBundle(params: {
  slug: string;
  database?: DatabaseClient;
  artifactStore?: ArtifactStore;
  buildRunner?: typeof runIsolatedViteBuild;
  buildOptions?: BuildRunnerOptions;
}): Promise<TemplatePreviewBuildOutcome> {
  const database = params.database ?? db;
  const artifactStore = params.artifactStore ?? getArtifactStore();
  const buildRunner = params.buildRunner ?? runIsolatedViteBuild;

  const template = await getPublishedTemplateBySlug(database, {
    slug: params.slug,
    includeFiles: true,
  });

  if (!template) {
    throw new NotFoundError(`Template '${params.slug}' not found`);
  }

  const expectedKey = getTemplateArtifactPrefix(template.slug, template.sourceChecksum);

  if (template.previewStatus === "ready" && template.previewArtifactKey) {
    const existingIndex = await artifactStore.getObject(
      `${template.previewArtifactKey}/index.html`
    );
    if (existingIndex) {
      return {
        previewStatus: "ready",
        previewArtifactKey: template.previewArtifactKey,
      };
    }
  }

  const lockKey = `${template.slug}:${template.sourceChecksum}`;
  const inFlight = getInFlightBuildMap();
  const existingBuild = inFlight.get(lockKey);
  if (existingBuild) {
    return existingBuild;
  }

  const files = template.files;
  if (!files || Object.keys(files).length === 0) {
    await markTemplatePreviewStatus(database, {
      slug: template.slug,
      expectedChecksum: template.sourceChecksum,
      previewStatus: "failed",
      previewArtifactKey: null,
    });
    return {
      previewStatus: "failed",
      previewArtifactKey: null,
      errorMessage: "Template snapshot has no files to build",
    };
  }

  let buildPromise: Promise<TemplatePreviewBuildOutcome> | null = null;
  buildPromise = (async (): Promise<TemplatePreviewBuildOutcome> => {
    let cleanup: (() => Promise<void>) | null = null;
    try {
      const result = await buildRunner(files, params.buildOptions);
      cleanup = result.cleanup;

      if (!result.success || !result.distDir) {
        await markTemplatePreviewStatus(database, {
          slug: template.slug,
          expectedChecksum: template.sourceChecksum,
          previewStatus: "failed",
          previewArtifactKey: null,
        });
        return {
          previewStatus: "failed",
          previewArtifactKey: null,
          errorMessage: result.errorMessage ?? "Template preview build failed",
        };
      }

      await artifactStore.uploadDirectory(expectedKey, result.distDir);

      await markTemplatePreviewStatus(database, {
        slug: template.slug,
        expectedChecksum: template.sourceChecksum,
        previewStatus: "ready",
        previewArtifactKey: expectedKey,
      });

      return {
        previewStatus: "ready",
        previewArtifactKey: expectedKey,
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Template preview build failed";
      await markTemplatePreviewStatus(database, {
        slug: template.slug,
        expectedChecksum: template.sourceChecksum,
        previewStatus: "failed",
        previewArtifactKey: null,
      }).catch(() => {});

      return {
        previewStatus: "failed",
        previewArtifactKey: null,
        errorMessage: message,
      };
    } finally {
      if (cleanup) {
        await cleanup().catch(() => {});
      }
      if (inFlight.get(lockKey) === buildPromise) {
        inFlight.delete(lockKey);
      }
    }
  })();

  inFlight.set(lockKey, buildPromise);
  return buildPromise;
}

/**
 * Builds and saves the static bundle of each listed template, one at a time so concurrent
 * `npm install`s do not compete. Failures stay recorded on the template (and retryable from the
 * preview modal) instead of being rebuilt on every visit.
 */
export async function warmTemplatePreviews(
  slugs: readonly string[],
  build: (params: { slug: string }) => Promise<TemplatePreviewBuildOutcome> = (params) =>
    ensureTemplatePreviewBundle(params)
): Promise<void> {
  for (const slug of slugs) {
    await build({ slug }).catch(() => undefined);
  }
}
