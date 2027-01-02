// Copyright 2026 The casbin Authors. All Rights Reserved.
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//      http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

import {query, request} from "@/backend/request";
import type {
  AccountUsageResult,
  Agent,
  AgentCatalogEntry,
  AgentEgress,
  AgentInstallJob,
  AgentInstance,
  AgentProviderConfig,
  AgentProviderFile,
  AgentRecord,
  AgentRuntime,
  AgentSession,
  AgentTranscript,
  AgentUpdate,
  AgentUsage,
  AgentSignin,
  AgentVersionCatalog,
  BrowseListing,
  ProviderStreamResult,
  SavedAccount,
  SavedAccounts,
  SwitchedAccount,
} from "@/types";

export interface PatchTarget {
  agentId: string;
  path: string;
  owner: string;
}

/** `data2` tells whether the scan ran inside a container. */
export function getAgents(forceRefresh = false) {
  return request<Agent[], boolean>(`/api/get-agents${forceRefresh ? "?refresh=true" : ""}`);
}

/** Every agent Gateway knows, which is more than the ones installed here. */
export function getAgentCatalog() {
  return request<AgentCatalogEntry[]>("/api/get-agent-catalog");
}

/**
 * Installs an agent this machine lacks; the job runs on past this response.
 * `version` pins it to one published release, empty for the current one.
 */
export function installAgent(agentId: string, version = "") {
  return request<AgentInstallJob>("/api/install-agent", "POST", {agentId: agentId, version: version});
}

/** Updates one installation through the package manager that installed it. */
export function upgradeAgent(target: PatchTarget) {
  return request<AgentInstallJob>("/api/upgrade-agent", "POST", target);
}

/** Moves one installation onto a chosen release, up or down. */
export function setAgentVersion(target: PatchTarget, version: string) {
  return request<AgentInstallJob>("/api/set-agent-version", "POST", {...target, version: version});
}

/** Removes one installation with the manager that installed it. */
export function uninstallAgent(target: PatchTarget) {
  return request<AgentInstallJob>("/api/uninstall-agent", "POST", target);
}

/** Lists one directory of the host, for picking a program out of it. */
export function browseLocalPath(path = "") {
  return request<BrowseListing>(`/api/browse-local-path${query({path: path})}`);
}

/** Records a program someone chose as an installation of an agent. */
export function addAgentPath(agentId: string, path: string) {
  return request<Agent>("/api/add-agent-path", "POST", {agentId: agentId, path: path});
}

/** Forgets one such program, leaving what is on disk alone. */
export function removeAgentPath(agentId: string, path: string) {
  return request<string>("/api/remove-agent-path", "POST", {agentId: agentId, path: path});
}

/** The releases one agent's package manager publishes, newest first. */
export function getAgentVersions(agentId: string, installMethod = "", forceRefresh = false) {
  return request<AgentVersionCatalog>(
    `/api/get-agent-versions${query({
      agentId: agentId,
      installMethod: installMethod,
      refresh: forceRefresh ? "true" : "",
    })}`,
  );
}

/**
 * Which installations have a newer release waiting, from cached lookups.
 * `scope` of "all" adds a row per agent this machine has none of, naming the
 * release a first install would land on.
 */
export function getAgentUpdates(forceRefresh = false, scope: "installed" | "all" = "installed") {
  return request<AgentUpdate[]>(
    `/api/get-agent-updates${query({
      refresh: forceRefresh ? "true" : "",
      scope: scope === "all" ? "all" : "",
    })}`,
  );
}

/** Every install and upgrade this Gateway process has run, newest first. */
export function getAgentInstallJobs() {
  return request<AgentInstallJob[]>("/api/get-agent-install-jobs");
}

export function patchAgent(target: PatchTarget) {
  return request<{followup?: string}>("/api/patch-agent", "POST", target);
}

export function unpatchAgent(target: PatchTarget) {
  return request<{followup?: string}>("/api/unpatch-agent", "POST", target);
}

export interface WorkspaceSnapshotRoute {
  agentId: string;
  provider: string;
  mode: string;
  fallbacks?: string[];
  strategy?: string;
}

export interface WorkspaceSnapshot {
  owner: string;
  name: string;
  createdTime: string;
  updatedTime: string;
  displayName: string;
  projectDir: string;
  description: string;
  routes: WorkspaceSnapshotRoute[];
}

export function getWorkspaceSnapshots() {
  return request<WorkspaceSnapshot[]>("/api/get-workspace-snapshots");
}

export function saveWorkspaceSnapshot(payload: {
  name?: string;
  displayName: string;
  projectDir?: string;
  description?: string;
}) {
  return request<WorkspaceSnapshot[]>("/api/save-workspace-snapshot", "POST", payload);
}

export function applyWorkspaceSnapshot(name: string) {
  return request<{applied: number; errors?: string[]}>("/api/apply-workspace-snapshot", "POST", {name});
}

export function deleteWorkspaceSnapshot(name: string) {
  return request<WorkspaceSnapshot[]>("/api/delete-workspace-snapshot", "POST", {name});
}

export function getAgentProcesses(forceRefresh = false) {
  return request<AgentRuntime[]>(`/api/get-agent-processes${forceRefresh ? "?refresh=true" : ""}`);
}

export function getAgentEgress(agentId: string, owner: string) {
  return request<AgentEgress>(`/api/get-agent-egress${query({agentId: agentId, owner: owner})}`);
}

export function startAgent(target: PatchTarget) {
  return request<AgentRuntime>("/api/start-agent", "POST", target);
}

export function stopAgent(target: PatchTarget) {
  return request<AgentRuntime>("/api/stop-agent", "POST", target);
}

/** The extra copies of one agent, each with its own account and run state. */
export function getAgentInstances(agent = "", forceRefresh = false) {
  return request<AgentInstance[]>(
    `/api/get-agent-instances${query({agent: agent, refresh: forceRefresh ? "true" : ""})}`,
  );
}

/**
 * Registers one more copy of an installed agent and lays out its state. The
 * server names it, so adding one is a single click; the name is edited after.
 */
export function addAgentInstance(target: PatchTarget) {
  return request<AgentInstance>("/api/add-agent-instance", "POST", target);
}

/** Renames one instance in the lists; its state directory stays where it is. */
export function renameAgentInstance(name: string, displayName: string) {
  return request<AgentInstance>("/api/update-agent-instance", "POST", {
    name: name,
    displayName: displayName,
  });
}

/** Forgets one instance; its state directory is left on disk. */
export function deleteAgentInstance(name: string) {
  return request<string>("/api/delete-agent-instance", "POST", {name: name});
}

export function startAgentInstance(name: string) {
  return request<AgentInstance>("/api/start-agent-instance", "POST", {name: name});
}

export function stopAgentInstance(name: string) {
  return request<AgentInstance>("/api/stop-agent-instance", "POST", {name: name});
}

/**
 * Points the URL scheme of the agent at one instance, so that the sign-in a
 * browser hands back opens that copy rather than the one the agent registered
 * itself for.
 */
export function captureAgentInstanceLink(name: string, capture: boolean) {
  return request<AgentInstance>("/api/capture-agent-instance-link", "POST", {
    name: name,
    capture: capture,
  });
}

/**
 * The sign-ins Gateway keeps aside for one agent, beside the one the agent is
 * using now. The installation says whose home that one is read from.
 */
export function getAgentAccounts(target: PatchTarget) {
  return request<SavedAccounts>(
    `/api/get-agent-accounts${query({agent: target.agentId, path: target.path, owner: target.owner})}`,
  );
}

/** What each stored sign-in of one agent has left, keyed by the stored name. */
export function getAgentAccountsUsage(agentId: string) {
  return request<Record<string, AccountUsageResult>>(
    `/api/get-agent-accounts-usage${query({agent: agentId})}`,
  );
}

/** Keeps a copy of the sign-in the agent is using, so a swap can be undone. */
export function saveAgentAccount(target: PatchTarget, displayName = "") {
  return request<SavedAccount>("/api/save-agent-account", "POST", {
    ...target,
    displayName: displayName,
  });
}

/** Stores an API key as an account of its own, swapped like any other. */
export function addAgentAccount(target: PatchTarget, apiKey: string, displayName = "") {
  return request<SavedAccount>("/api/add-agent-account", "POST", {
    ...target,
    apiKey: apiKey,
    displayName: displayName,
  });
}

/** Puts one stored sign-in back into the agent, saving what it replaces. */
export function switchAgentAccount(target: PatchTarget, name: string) {
  return request<SwitchedAccount>("/api/switch-agent-account", "POST", {...target, name: name});
}

export function renameAgentAccount(name: string, displayName: string) {
  return request<string>("/api/update-agent-account", "POST", {
    name: name,
    displayName: displayName,
  });
}

/** Forgets Gateway's copy of one sign-in; the agent keeps what it is using. */
export function deleteAgentAccount(name: string) {
  return request<string>("/api/delete-agent-account", "POST", {name: name});
}

/** Starts a browser sign-in and stores the account it brings back. */
export function signInAgentAccount(target: PatchTarget) {
  return request<AgentSignin>("/api/sign-in-agent-account", "POST", target);
}

export function getAgentSignin(id: string) {
  return request<AgentSignin>(`/api/get-agent-signin${query({id: id})}`);
}

/** Ends a sign-in still waiting for the browser, freeing it for the next one.
 *  Closing the page is not something the agent can see, so this is what says so. */
export function cancelAgentSignin(id: string) {
  return request<AgentSignin>(`/api/cancel-agent-signin${query({id: id})}`, "POST");
}

export interface AgentRouting {
  provider: string;
  fallbacks: string[];
  mode: string;
  /** How the providers are taken in turn. Empty tries them as listed. */
  strategy?: string;
}

export function setAgentFailoverPaused(agentId: string, paused: boolean) {
  return request("/api/set-agent-failover-paused", "POST", {agentId, paused});
}

export function updateAgentRouting(agentId: string, routing: AgentRouting) {
  return request("/api/update-agent-routing", "POST", {agentId: agentId, ...routing});
}

export type AgentProviderTarget = Pick<Agent, "agentId" | "name" | "provider">;

/** The tray's agent list reads provider assignments without patching agent files. */
export function getAgentProviderTargets() {
  return request<{agents: AgentProviderTarget[]}>("/api/get-tray-menu");
}

/** Select a provider using the same switch as the tray. */
export function setAgentProvider(agentId: string, provider: string) {
  return request<string>("/api/set-agent-provider", "POST", {agentId, provider});
}

export interface NativeProviderPreview {
  provider: {displayName: string; baseUrl: string; protocol: string; model: string};
  revision: string;
}

export function previewNativeProvider(target: PatchTarget) {
  return request<NativeProviderPreview>("/api/import-native-provider", "POST", target);
}

export function saveNativeProvider(target: PatchTarget, revision: string) {
  return request<string>("/api/import-native-provider", "POST", {...target, revision});
}

/** What a switch would write, rendered without touching a file. */
export function planAgentProvider(target: PatchTarget) {
  return request<AgentProviderFile[]>("/api/plan-agent-provider", "POST", target);
}

export function applyAgentProvider(target: PatchTarget) {
  return request<AgentProviderConfig>("/api/apply-agent-provider", "POST", target);
}

export function restoreAgentProvider(target: PatchTarget) {
  return request<AgentProviderConfig>("/api/restore-agent-provider", "POST", target);
}

export function checkAgentProviderStream(agentId: string, provider: string) {
  return request<ProviderStreamResult>("/api/check-agent-provider-stream", "POST", {agentId, provider});
}

export function getAgentRecords(agent = "", eventType = "", outcome = "", session = "", limit = 200) {
  return request<AgentRecord[]>(
    `/api/get-agent-records${query({
      agent: agent,
      eventType: eventType,
      outcome: outcome,
      session: session,
      limit: limit,
    })}`,
  );
}

export function getAgentSessions(agent = "") {
  return request<AgentSession[]>(`/api/get-agent-sessions${query({agent: agent})}`);
}

/**
 * What the agents spent, read from the transcripts they write themselves. LLM
 * Records only holds what went through Gateway, so this is the account of an
 * agent talking to its vendor directly - and the one with something to show
 * before anything is routed at all.
 *
 * `days` bounds the window to that many calendar days ending today.
 */
export function getAgentUsage(agent = "", days = 0) {
  return request<AgentUsage>(`/api/get-agent-usage${query({agent: agent, days: days})}`);
}

/** The conversation inside one session, read from the agent's own transcript. */
export function getAgentSession(agent: string, session: string) {
  return request<AgentTranscript>(`/api/get-agent-session${query({agent: agent, session: session})}`);
}
