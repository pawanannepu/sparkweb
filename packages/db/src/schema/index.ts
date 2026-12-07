import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { apiKeys } from "./api-keys";
import type { accounts, sessions, users, verificationTokens } from "./auth";
import type { deployments } from "./deployments";
import type { designAttachments, designOutlines } from "./design-inputs";
import type { projectBranches } from "./project-branches";
import type { projectDomains } from "./project-domains";
import type { projectQueries } from "./project-queries";
import type { projects } from "./projects";
import type { promptMessages, promptThreads } from "./prompt-threads";
import type { snapshots } from "./snapshots";
import type { hostRoutes, storedObjects } from "./storage";
import type { templateProfiles } from "./template-profiles";
import type { userPreferences } from "./user-preferences";

export * from "./api-keys";
export * from "./auth";
export * from "./deployments";
export * from "./design-inputs";
export * from "./project-branches";
export * from "./project-connections";
export * from "./project-domains";
export * from "./project-queries";
export * from "./projects";
export * from "./prompt-threads";
export * from "./snapshots";
export * from "./storage";
export * from "./template-profiles";
export * from "./user-preferences";

export type User = InferSelectModel<typeof users>;
export type NewUser = InferInsertModel<typeof users>;

export type Account = InferSelectModel<typeof accounts>;
export type NewAccount = InferInsertModel<typeof accounts>;

export type Session = InferSelectModel<typeof sessions>;
export type NewSession = InferInsertModel<typeof sessions>;

export type VerificationToken = InferSelectModel<typeof verificationTokens>;
export type NewVerificationToken = InferInsertModel<typeof verificationTokens>;

export type ApiKey = InferSelectModel<typeof apiKeys>;
export type NewApiKey = InferInsertModel<typeof apiKeys>;

export type Project = InferSelectModel<typeof projects>;
export type NewProject = InferInsertModel<typeof projects>;

export type ProjectBranch = InferSelectModel<typeof projectBranches>;
export type NewProjectBranch = InferInsertModel<typeof projectBranches>;

export type ProjectDomain = InferSelectModel<typeof projectDomains>;
export type NewProjectDomain = InferInsertModel<typeof projectDomains>;

export type PromptThread = InferSelectModel<typeof promptThreads>;
export type NewPromptThread = InferInsertModel<typeof promptThreads>;

export type PromptMessage = InferSelectModel<typeof promptMessages>;
export type NewPromptMessage = InferInsertModel<typeof promptMessages>;

export type Snapshot = InferSelectModel<typeof snapshots>;
export type NewSnapshot = InferInsertModel<typeof snapshots>;

export type Deployment = InferSelectModel<typeof deployments>;
export type NewDeployment = InferInsertModel<typeof deployments>;

export type ProjectQuery = InferSelectModel<typeof projectQueries>;
export type NewProjectQuery = InferInsertModel<typeof projectQueries>;

export type DesignAttachment = InferSelectModel<typeof designAttachments>;
export type NewDesignAttachment = InferInsertModel<typeof designAttachments>;

export type DesignOutline = InferSelectModel<typeof designOutlines>;
export type NewDesignOutline = InferInsertModel<typeof designOutlines>;

export type TemplateProfile = InferSelectModel<typeof templateProfiles>;
export type NewTemplateProfile = InferInsertModel<typeof templateProfiles>;

export type UserPreferences = InferSelectModel<typeof userPreferences>;
export type NewUserPreferences = InferInsertModel<typeof userPreferences>;
export type StoredObject = InferSelectModel<typeof storedObjects>;
export type NewStoredObject = InferInsertModel<typeof storedObjects>;
export type HostRoute = InferSelectModel<typeof hostRoutes>;
