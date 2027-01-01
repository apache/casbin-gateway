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

import * as React from "react";
import {Link, useLocation, useNavigate} from "react-router-dom";
import {
  ChevronDown,
  ExternalLink,
  FileClock,
  Plug,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import i18next from "i18next";

import * as AgentBackend from "@/backend/AgentBackend";
import * as ProviderBackend from "@/backend/ProviderBackend";
import * as Setting from "@/Setting";
import {ProviderIconField} from "@/components/ProviderIcon";
import {ProviderGridCard} from "@/components/ProviderGridCard";
import {ProviderLoginField, signedInAs} from "@/components/ProviderLoginField";
import {ClaudeModelsField} from "@/components/ClaudeModelsField";
import {ProviderModelsField} from "@/components/ProviderModelsField";
import {ProviderSourcePicker, sourceTitle} from "@/components/ProviderSourcePicker";
import {ProviderTestField, useProviderTest} from "@/components/ProviderTestField";
import {ErrorState} from "@/components/shared/empty-state";
import {Field, FormDialog} from "@/components/shared/form-dialog";
import {PageContainer, PageHeader} from "@/components/shared/page-header";
import {PasswordInput} from "@/components/shared/password-input";
import {baseUrlOptions, providerTypeOptions, wireApiOptions} from "@/components/shared/brand-options";
import {SearchSelect, SimpleSelect} from "@/components/shared/simple-select";
import {MessageAlert} from "@/components/ui/alert";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from "@/components/ui/card";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {clearDraft, readDraft, writeDraft, type Draft} from "@/lib/draft";
import {
  authModeOptions,
  authProvider,
  baseUrlPlaceholder,
  customSource,
  providerIdOf,
  providerSlug,
  providerSources,
  usesClientAuth,
  usesSubscription,
  type ProviderSource,
} from "@/lib/providers";
import {cn} from "@/lib/utils";
import type {Account, Agent, Provider, ProviderHealth, ProviderQuota} from "@/types";

function newProvider(owner: string, label = "New Provider"): Provider {
  return {
    owner: owner,
    // The server appends a number when this is taken, so a second account with
    // the same vendor keeps a name someone can read.
    name: providerSlug(label),
    displayName: label,
    type: "openai",
    status: "enabled",
    models: [],
    priority: 0,
    baseUrl: "",
    apiKey: "",
    authMode: authProvider,
    icon: "",
    notes: "",
  };
}

/** What a picked source leaves to fill in, which for a subscription is nothing. */
function providerFromSource(owner: string, source: ProviderSource): Provider {
  return {...newProvider(owner, sourceTitle(source)), ...source.provider};
}

function providerCopy(owner: string, original: Provider, displayName: string): Provider {
  const vendor = usesSubscription(original) ? original.subscriptionVendor : undefined;
  const authMode = usesSubscription(original) && !vendor ? authProvider : original.authMode || authProvider;
  return {
    ...newProvider(owner, displayName),
    type: original.type,
    protocol: original.protocol,
    baseUrl: original.baseUrl,
    models: [...(original.models ?? [])],
    claudeModels: original.claudeModels,
    icon: original.icon,
    status: original.status === "disabled" ? "disabled" : "enabled",
    authMode,
    subscriptionVendor: vendor,
  };
}

/** A half-filled add-provider form, kept in the browser until it is submitted. */
interface ProviderDraft {
  provider: Provider;
  /** Which source card it was started from, so resuming reopens the same form. */
  source: string;
  copiedFrom?: string;
}

/**
 * The fields the source already answered. They stay reachable — a preset is a
 * starting point, not a lock — but out of the way of the one field, if any,
 * that is actually left to fill in.
 */
function Advanced({defaultOpen, children}: {defaultOpen: boolean; children: React.ReactNode}) {
  const [open, setOpen] = React.useState(defaultOpen);

  return (
    <div className="grid gap-4 md:col-span-2">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="text-muted-foreground hover:text-foreground flex w-fit items-center gap-1 text-sm"
      >
        <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
        {i18next.t("general:Advanced")}
      </button>
      {open ? <div className="grid gap-4 md:grid-cols-2">{children}</div> : null}
    </div>
  );
}

const pageSize = 10;

export default function ProviderListPage({account}: {account: Account}) {
  const navigate = useNavigate();
  const location = useLocation();
  const isAdmin = Setting.isAdminUser(account);
  const [data, setData] = React.useState<Provider[]>([]);
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);
  // Empty because there is nothing, or empty because the listing failed? The
  // two must never render the same: being told that an account which holds your
  // API keys has no providers is alarming when it is really a dropped request.
  const [error, setError] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState("");
  // The text is applied a moment after typing stops; the status at once.
  const [appliedSearch, setAppliedSearch] = React.useState("");
  const [status, setStatus] = React.useState("");
  const filtered = appliedSearch !== "" || status !== "";
  // Whether the listing on screen came from a search, which is not the same as
  // a search being set: clearing one must not flash the empty-catalog card
  // while the full listing is still on its way.
  const [listedFiltered, setListedFiltered] = React.useState(false);
  // Only the newest listing may land: a slow answer for an older search, or a
  // refresh started before the filters changed, must not replace it.
  const latestRequest = React.useRef(0);
  const [moving, setMoving] = React.useState(false);
  const [dragged, setDragged] = React.useState("");
  const [dropTarget, setDropTarget] = React.useState("");
  const canReorder = isAdmin && search.trim() === "" && !filtered && !listedFiltered && !moving && !loading && !error;
  const endDrag = () => { setDragged(""); setDropTarget(""); };
  React.useEffect(() => {
    if (!canReorder) {
      endDrag();
    }
  }, [canReorder]);
  const [addOpen, setAddOpen] = React.useState(false);
  const [adding, setAdding] = React.useState(false);
  const [form, setForm] = React.useState<Provider>(() => newProvider(account.name));
  // null while the dialog is still asking where the credentials come from.
  const [source, setSource] = React.useState<ProviderSource | null>(null);
  const [copiedFrom, setCopiedFrom] = React.useState("");
  const [nameError, setNameError] = React.useState("");
  const [health, setHealth] = React.useState<ProviderHealth[]>([]);
  const [quotas, setQuotas] = React.useState<ProviderQuota[]>([]);
  const [refreshingQuotas, setRefreshingQuotas] = React.useState(false);
  const [agents, setAgents] = React.useState<Agent[] | null | undefined>(undefined);
  const [binding, setBinding] = React.useState("");
  const draftKey = `provider-new:${account.name}`;
  const [draft, setDraft] = React.useState<Draft<ProviderDraft> | null>(() =>
    readDraft<ProviderDraft>(draftKey),
  );
  const test = useProviderTest(addOpen ? form : null);

  // What a picked source fills in by itself is not worth keeping, so a draft
  // starts existing at the first thing typed on top of it.
  const dirty =
    source !== null && JSON.stringify(form) !== JSON.stringify(providerFromSource(account.name, source));

  // Closing the dialog — or the tab — must not cost what was typed, so the form
  // is written down as it is filled in and only dropped once it is stored.
  React.useEffect(() => {
    if (!addOpen || source === null || !dirty) {
      return;
    }
    const id = setTimeout(() => setDraft(writeDraft(draftKey, {provider: form, source: source.key, copiedFrom})), 400);
    return () => clearTimeout(id);
  }, [addOpen, copiedFrom, dirty, draftKey, form, source]);

  const fetchProviders = React.useCallback(
    (nextPage = page) => {
      const request = ++latestRequest.current;
      setLoading(true);
      return ProviderBackend.getProviders(
        isAdmin ? "" : account.name, nextPage, pageSize, "displayRank", "descend", appliedSearch, status,
      )
        .then(res => {
          if (request !== latestRequest.current) {
            return;
          }
          if (res.status === "ok") {
            const count = res.data2 ?? 0;
            setData(res.data ?? []);
            setTotal(count);
            setListedFiltered(appliedSearch !== "" || status !== "");
            // Past the last page the server answers with the last page, e.g.
            // after deleting the only provider on it.
            setPage(Math.min(nextPage, Math.max(1, Math.ceil(count / pageSize))));
            setError("");
          } else {
            setError(res.msg || i18next.t("provider:Failed to get providers"));
          }
        })
        .catch(failure => {
          if (request === latestRequest.current) {
            setError(failure.message || String(failure));
          }
        })
        .then(() => {
          if (request === latestRequest.current) {
            setLoading(false);
            setLoaded(true);
          }
        });
    },
    [account.name, appliedSearch, isAdmin, page, status],
  );

  React.useEffect(() => {
    const id = setTimeout(() => setAppliedSearch(search.trim()), 250);
    return () => clearTimeout(id);
  }, [search]);

  React.useEffect(() => {
    fetchProviders(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account.name, appliedSearch, isAdmin, status]);

  const clearFilters = () => {
    setSearch("");
    setAppliedSearch("");
    setStatus("");
  };

  const moveProvider = async(provider: Provider, index: number, step: number) => {
    if (!canReorder || step === 0) {
      return;
    }
    const from = (page - 1) * pageSize + index;
    const to = from + step;
    let nextPage = page;
    setMoving(true);
    try {
      const result = await ProviderBackend.moveProvider(providerIdOf(provider), from, to);
      if (result.status === "ok") {
        nextPage = Math.floor(to / pageSize) + 1;
      } else {
        Setting.showMessage("error", result.msg || i18next.t("provider:Failed to reorder providers"));
      }
    } catch (err) {
      Setting.showMessage("error", err instanceof Error ? err.message : String(err));
    } finally {
      await fetchProviders(nextPage);
      setMoving(false);
    }
  };

  // What the proxy has seen of each provider lives in memory and changes as
  // requests are relayed, so it is polled rather than read once.
  React.useEffect(() => {
    const load = () => {
      ProviderBackend.getProviderHealth()
        .then(res => setHealth(res.status === "ok" ? (res.data ?? []) : []))
        .catch(() => setHealth([]));
    };

    load();
    const interval = setInterval(load, 10000);
    return () => clearInterval(interval);
  }, []);

  // The balances are read from the cache first so the table fills in at once,
  // then refreshed for whichever provider has a stale answer.
  const loadQuotas = React.useCallback((force: boolean) => {
    setRefreshingQuotas(true);
    ProviderBackend.refreshProviderQuotas("", force)
      .then(res => setQuotas(res.status === "ok" ? (res.data ?? []) : []))
      .catch(() => undefined)
      .then(() => setRefreshingQuotas(false));
  }, []);

  // Which agent a provider answers for is the thing this page is really about,
  // so the agents are loaded next to them. A non-admin cannot list them, and the
  // card leaves that line out; a list that failed to load says so instead of
  // claiming that no agent uses the provider.
  const loadAgents = React.useCallback(() => {
    if (!isAdmin) {
      return;
    }
    AgentBackend.getAgents()
      .then(res => setAgents(res.status === "ok" ? (res.data ?? []) : null))
      .catch(() => setAgents(null));
  }, [isAdmin]);

  React.useEffect(() => {
    loadAgents();
  }, [loadAgents]);

  React.useEffect(() => {
    ProviderBackend.getProviderQuotas()
      .then(res => setQuotas(res.status === "ok" ? (res.data ?? []) : []))
      .catch(() => undefined)
      .then(() => loadQuotas(false));
  }, [loadQuotas]);

  const discardDraft = () => {
    clearDraft(draftKey);
    setDraft(null);
  };

  // Reopens the form exactly where it was left, source card included.
  const resumeDraft = () => {
    if (draft === null) {
      return;
    }
    setForm(draft.value.provider);
    setSource(providerSources.find(item => item.key === draft.value.source) ?? null);
    setCopiedFrom(draft.value.copiedFrom ?? "");
    setNameError("");
    setAddOpen(true);
  };

  const closeAddDialog = (open: boolean) => {
    setAddOpen(open);
    if (open) {
      return;
    }
    const saved = source !== null && dirty
      ? writeDraft(draftKey, {provider: form, source: source.key, copiedFrom})
      : draft;
    setDraft(saved);
    if (saved !== null) {
      Setting.showMessage("info", i18next.t("provider:Draft saved"));
    }
  };

  const openAddDialog = (start?: ProviderSource) => {
    setForm(start ? providerFromSource(account.name, start) : newProvider(account.name));
    setSource(start ?? null);
    setCopiedFrom("");
    setNameError("");
    setAddOpen(true);
  };

  const duplicateProvider = (provider: Provider) => {
    const source = providerSources.find(item => item.key === customSource);
    if (!source) {
      return;
    }
    const originalName = provider.displayName || provider.name;
    const displayName = i18next.t("provider:{name} copy").replace("{name}", originalName);
    const copy = providerCopy(account.name, provider, displayName);
    setForm(copy);
    setSource(source);
    setCopiedFrom(originalName);
    setNameError("");
    setDraft(writeDraft(draftKey, {provider: copy, source: source.key, copiedFrom: originalName}));
    setAddOpen(true);
  };

  const setFormField = <K extends keyof Provider>(key: K, value: Provider[K]) => {
    setForm(prev => ({...prev, [key]: value}));
  };

  const pickSource = (picked: ProviderSource) => {
    setForm(providerFromSource(account.name, picked));
    setNameError("");
    setSource(picked);
    setCopiedFrom("");
  };

  // What a link carries — a base URL and often a key — fills the same form a
  // card would, and then stops: it is shown before anything is stored.
  const fillFromLink = React.useCallback(
    (parsed: Provider) => {
      setForm({...newProvider(account.name, parsed.displayName), ...parsed, name: providerSlug(parsed.displayName)});
      setNameError("");
      setSource(providerSources.find(item => item.key === customSource) ?? null);
      setCopiedFrom("");
      setAddOpen(true);
    },
    [account.name],
  );

  const importLink = (link: string) => {
    return ProviderBackend.parseProviderLink(link)
      .then(res => {
        if (res.status !== "ok") {
          Setting.showMessage("error", res.msg || i18next.t("provider:This link cannot be read"));
          return;
        }
        fillFromLink(res.data);
      })
      .catch(error => Setting.showMessage("error", `${error}`));
  };

  // A link clicked outside the browser lands on the import page, which sends
  // the provider it carried on to here. It travels in history state rather than
  // in the address because it holds a key; clearing it is what stops a reload
  // from opening the dialog again.
  React.useEffect(() => {
    const imported = (location.state as {importProvider?: Provider} | null)?.importProvider;
    if (imported === undefined) {
      return;
    }
    fillFromLink(imported);
    navigate(location.pathname, {replace: true, state: null});
  }, [location, navigate, fillFromLink]);

  // The upstream is probed before the provider is stored, so a key that was
  // pasted wrong is caught here rather than by the first agent that uses it.
  const submitProvider = () => {
    if (form.displayName.trim() === "") {
      setNameError(i18next.t("general:Name cannot be empty"));
      return;
    }
    test.guard(addProvider);
  };

  const addProvider = () => {
    const displayName = form.displayName.trim();
    setAdding(true);
    ProviderBackend.addProvider({...form, displayName: displayName, name: providerSlug(displayName)})
      .then(res => {
        setAdding(false);
        if (res.status === "error") {
          Setting.showMessage("error", `${i18next.t("provider:Failed to add")}: ${res.msg}`);
        } else {
          Setting.showMessage("success", i18next.t("provider:Provider added successfully"));
          discardDraft();
          setAddOpen(false);
          fetchProviders();
        }
      })
      .catch(error => {
        setAdding(false);
        Setting.showMessage("error", `${i18next.t("provider:Failed to add")}: ${error}`);
      });
  };

  // Switching is one call: the server rewrites the configuration of an agent it
  // already switched, so nothing else has to be clicked afterwards.
  const bindAgent = (agent: Agent, provider: Provider) => {
    setBinding(agent.agentId);
    AgentBackend.updateAgentRouting(agent.agentId, {
      provider: providerIdOf(provider),
      fallbacks: [],
      mode: agent.mode || "gateway",
      strategy: agent.strategy ?? "",
    })
      .then(res => {
        if (res.status === "ok") {
          Setting.showMessage(
            "success",
            `${i18next.t("provider:Switched")}: ${agent.name} → ${provider.displayName || provider.name}`,
          );
          loadAgents();
        } else {
          Setting.showMessage("error", res.msg || i18next.t("agent:Failed to update agent provider"));
          loadAgents();
        }
      })
      .catch(error => Setting.showMessage("error", `${error}`))
      .then(() => setBinding(""));
  };

  const deleteProvider = (provider: Provider) =>
    ProviderBackend.deleteProvider(provider)
      .then(res => {
        if (res.status === "error") {
          Setting.showMessage("error", `${i18next.t("provider:Failed to delete")}: ${res.msg}`);
          return;
        }
        Setting.showMessage("success", i18next.t("provider:Provider deleted successfully"));
        fetchProviders();
        loadAgents();
      })
      .catch(error =>
        Setting.showMessage("error", `${i18next.t("provider:Failed to delete")}: ${error}`),
      );

  return (
    <PageContainer>
      <PageHeader
        title={i18next.t("provider:Providers")}
        description={i18next.t("provider:Page description")}
        actions={
          <>
            {/* The audit of these same providers, which used to be a tab here
                and is now a page: it grades every one of them, and a grade is
                not something to go looking for behind a tab. */}
            {isAdmin ? (
              <Button asChild variant="ghost">
                <Link to="/authenticity">
                  <ShieldCheck />
                  {i18next.t("audit:Authenticity")}
                </Link>
              </Button>
            ) : null}
            {draft === null ? null : (
              <Button variant="outline" onClick={resumeDraft}>
                <FileClock />
                {i18next.t("provider:Continue draft")}
              </Button>
            )}
            <Button onClick={() => openAddDialog()}>
              <Plus />
              {i18next.t("provider:New Provider")}
            </Button>
          </>
        }
      />

      {error !== "" && data.length === 0 ? (
        <Card>
          <ErrorState error={error} onRetry={() => fetchProviders()} />
        </Card>
      ) : loaded && error === "" && data.length === 0 && !listedFiltered && !filtered && search === "" ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Plug className="size-4" />
              {i18next.t("provider:No providers yet")}
            </CardTitle>
            <CardDescription>{i18next.t("provider:No providers yet detail")}</CardDescription>
          </CardHeader>
          <CardContent>
            <ProviderSourcePicker onPick={openAddDialog} onLink={importLink} onCcSwitch={() => navigate("/import")} />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {/* A refresh that failed leaves the last good listing on screen: the
              providers below are stale, not gone. */}
          {error !== "" ? <MessageAlert title={i18next.t("provider:Failed to get providers")} description={error} /> : null}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-72">
              <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
              <Input
                type="search"
                value={search}
                onChange={event => setSearch(event.target.value)}
                onKeyDown={event => {
                  if (event.key === "Escape") {
                    setSearch("");
                  }
                }}
                placeholder={i18next.t("provider:Search providers")}
                aria-label={i18next.t("provider:Search providers")}
                className="h-9 pl-8"
                disabled={moving}
              />
            </div>
            <SimpleSelect
              size="sm"
              className="w-36"
              aria-label={i18next.t("provider:Status")}
              value={status}
              onChange={setStatus}
              disabled={moving}
              options={[
                {value: "", label: i18next.t("provider:All statuses")},
                {value: "enabled", label: i18next.t("provider:Enabled")},
                {value: "disabled", label: i18next.t("provider:Disabled")},
              ]}
            />
            <p className="text-muted-foreground text-sm">
              {filtered
                ? i18next.t("provider:Matching providers").replace("{count}", String(total))
                : `${total} ${i18next.t(total === 1 ? "provider:Provider" : "provider:Providers")}`}
            </p>
            <div className="ml-auto flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => loadQuotas(true)} loading={refreshingQuotas}>
                <Wallet />
                {i18next.t("provider:Refresh balances")}
              </Button>
              <Button variant="outline" size="sm" onClick={() => fetchProviders()} loading={loading} disabled={moving}>
                <RefreshCw />
                {i18next.t("general:Refresh")}
              </Button>
            </div>
          </div>

          {filtered && isAdmin && data.length > 0 ? (
            <p className="text-muted-foreground text-xs">{i18next.t("provider:Clear the search to reorder")}</p>
          ) : null}
          {listedFiltered && !loading && error === "" && data.length === 0 ? (
            <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm">
              {i18next.t("provider:No matching providers")}
              <Button variant="outline" size="sm" onClick={clearFilters}>{i18next.t("provider:Clear filters")}</Button>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {data.map((provider, index) => (
              <ProviderGridCard
                key={providerIdOf(provider)}
                provider={provider}
                agents={agents}
                health={health.find(item => item.provider === providerIdOf(provider))}
                quota={quotas.find(item => item.provider === providerIdOf(provider))}
                busy={binding !== ""}
                onEdit={() => navigate(`/providers/${provider.owner}/${provider.name}`)}
                onDuplicate={() => duplicateProvider(provider)}
                hasDraft={draft !== null}
                canCheckAddress={isAdmin}
                reorder={canReorder && data.length > 1 ? {
                  active: dropTarget === providerIdOf(provider) && dragged !== providerIdOf(provider),
                  start: event => {
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("application/x-casbin-provider", providerIdOf(provider));
                    setDragged(providerIdOf(provider));
                  },
                  end: endDrag,
                  leave: () => setDropTarget(""),
                  over: event => {
                    if (dragged && event.dataTransfer.types.includes("application/x-casbin-provider")) {
                      event.preventDefault();
                      event.dataTransfer.dropEffect = "move";
                      setDropTarget(providerIdOf(provider));
                    }
                  },
                  drop: event => {
                    const from = data.findIndex(item => providerIdOf(item) === dragged);
                    if (from >= 0 && event.dataTransfer.getData("application/x-casbin-provider") === dragged) {
                      event.preventDefault();
                      void moveProvider(data[from], from, index - from);
                    }
                    endDrag();
                  },
                } : undefined}
                // Positions in a filtered listing are not catalog positions.
                order={isAdmin && !filtered && !listedFiltered && total > 1 ? {
                  up: (page > 1 || index > 0) && canReorder,
                  down: (page - 1) * pageSize + index + 1 < total && canReorder,
                  move: step => moveProvider(provider, index, step),
                } : undefined}
                onDelete={() => deleteProvider(provider)}
                onBind={agent => bindAgent(agent, provider)}
              />
            ))}
          </div>

          {total > pageSize ? (
            <div className="flex justify-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={moving || loading || page <= 1}
                onClick={() => fetchProviders(page - 1)}
              >
                {i18next.t("general:Previous")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={moving || loading || page * pageSize >= total}
                onClick={() => fetchProviders(page + 1)}
              >
                {i18next.t("general:Next")}
              </Button>
            </div>
          ) : null}
        </div>
      )}

      <FormDialog
        open={addOpen}
        onOpenChange={closeAddDialog}
        title={i18next.t(copiedFrom === "" ? "provider:New Provider" : "provider:Duplicate provider")}
        description={copiedFrom !== ""
          ? i18next.t("provider:Duplicate provider hint").replace("{name}", copiedFrom)
          : source === null ? i18next.t("provider:Source hint") : undefined}
        size="xl"
        columns={source === null ? 1 : 2}
        note={
          draft === null || source === null ? undefined : (
            <span className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
              <FileClock className="size-3.5" />
              {i18next.t("provider:Draft saved")} · {new Date(draft.savedAt).toLocaleTimeString()}
              <Button type="button" size="xs" variant="ghost" onClick={discardDraft}>
                {i18next.t("provider:Discard draft")}
              </Button>
            </span>
          )
        }
        submitting={adding || test.testing}
        // A provider that spends a subscription is nothing until it is signed
        // in: there would be no credential to send.
        submitDisabled={usesSubscription(form) && signedInAs(form) === ""}
        submitText={i18next.t("provider:Add provider")}
        onSubmit={submitProvider}
        // Nothing is filled in yet while the source is still being picked, so
        // there is nothing to submit.
        footer={
          source === null ? (
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
              {i18next.t("general:Cancel")}
            </Button>
          ) : undefined
        }
      >
        {source === null ? (
          <>
            {draft === null ? null : (
              <MessageAlert
                variant="info"
                title={i18next.t("provider:Unfinished draft")}
                description={
                  <>
                    <p>{`${draft.value.provider.displayName || i18next.t("provider:New Provider")} · ${new Date(draft.savedAt).toLocaleString()}`}</p>
                    <p className="text-xs opacity-80">{i18next.t("provider:Draft hint")}</p>
                  </>
                }
                action={
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="xs" onClick={resumeDraft}>
                      <FileClock />
                      {i18next.t("provider:Continue draft")}
                    </Button>
                    <Button type="button" size="xs" variant="ghost" onClick={discardDraft}>
                      {i18next.t("provider:Discard draft")}
                    </Button>
                  </div>
                }
              />
            )}
            <ProviderSourcePicker onPick={pickSource} onLink={importLink} onCcSwitch={() => navigate("/import")} />
          </>
        ) : (
          <>
            <Field label={i18next.t("provider:Source")} className="md:col-span-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="info">{sourceTitle(source)}</Badge>
                {usesClientAuth(form) ? (
                  <Badge variant="muted">{i18next.t("provider:Caller's own login")}</Badge>
                ) : null}
                {usesSubscription(form) ? (
                  <Badge variant="muted">{i18next.t("provider:Held sign-in")}</Badge>
                ) : null}
                <Button type="button" size="xs" variant="ghost" onClick={() => {
                  setSource(null);
                  setCopiedFrom("");
                }}>
                  {i18next.t("provider:Change source")}
                </Button>
              </div>
            </Field>
            {source.key === customSource ? (
              <Field
                label={i18next.t("provider:Base URL")}
                htmlFor="provider-base-url"
                className="md:col-span-2"
                hint={i18next.t("provider:Custom base URL hint")}
              >
                <SearchSelect
                  allowCustomValue
                  id="provider-base-url"
                  value={form.baseUrl}
                  placeholder={baseUrlPlaceholder(form.type)}
                  options={baseUrlOptions(form.type)}
                  onChange={value => setFormField("baseUrl", value)}
                />
              </Field>
            ) : null}
            <Field
              label={i18next.t("general:Name")}
              htmlFor="provider-display-name"
              required
              error={nameError}
              hint={i18next.t("provider:Name hint")}
            >
              <Input
                id="provider-display-name"
                value={form.displayName}
                onChange={event => {
                  // One field, because two names to invent is one too many. The
                  // identifier follows what was typed until it is edited by hand.
                  setForm(prev => ({
                    ...prev,
                    displayName: event.target.value,
                    name: providerSlug(event.target.value),
                  }));
                  setNameError("");
                }}
              />
            </Field>
            {usesSubscription(form) ? (
              <ProviderLoginField
                provider={form}
                vendor={source.vendor ?? form.subscriptionVendor ?? ""}
                onSignedIn={session =>
                  setForm(prev => ({
                    ...prev,
                    loginId: session.id,
                    subscriptionAccount: session.account ?? "",
                    subscriptionPlan: session.plan ?? "",
                    models: prev.models.length > 0 ? prev.models : (session.models ?? []),
                  }))
                }
              />
            ) : usesClientAuth(form) ? null : (
              <Field
                label={
                  <span className="flex flex-wrap items-center gap-2">
                    {i18next.t("provider:API Key")}
                    {/* The form is asking for a key, so it says where to get one. */}
                    {source.website ? (
                      <a
                        href={source.website}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary inline-flex items-center gap-1 text-xs font-normal hover:underline"
                      >
                        <ExternalLink className="size-3" />
                        {i18next.t("provider:Get a key from {vendor}").replace("{vendor}", source.label)}
                      </a>
                    ) : null}
                  </span>
                }
                htmlFor="provider-api-key"
                hint={i18next.t("provider:API Key ownership hint")}
              >
                <PasswordInput
                  id="provider-api-key"
                  placeholder="sk-..."
                  value={form.apiKey}
                  onChange={event => setFormField("apiKey", event.target.value)}
                />
              </Field>
            )}
            <ProviderModelsField
              provider={form}
              className="md:col-span-2"
              hint={
                usesClientAuth(form) || usesSubscription(form)
                  ? i18next.t("provider:Any model hint")
                  : i18next.t("provider:Models hint")
              }
              onChange={value => setFormField("models", value)}
            />
            <ClaudeModelsField
              provider={form}
              className="md:col-span-2"
              onChange={value => setFormField("claudeModels", value)}
            />
            <ProviderTestField test={test} submitText={i18next.t("provider:Add provider")} />
            <Field
              label={i18next.t("provider:Notes")}
              htmlFor="provider-notes"
              hint={i18next.t("provider:Notes hint")}
            >
              <Textarea
                id="provider-notes"
                rows={2}
                value={form.notes}
                onChange={event => setFormField("notes", event.target.value)}
              />
            </Field>
            {copiedFrom === "" ? null : (
              <Field label={i18next.t("provider:Status")}>
                <SimpleSelect
                  value={form.status}
                  onChange={value => setFormField("status", value)}
                  options={[
                    {label: i18next.t("provider:Enabled"), value: "enabled"},
                    {label: i18next.t("provider:Disabled"), value: "disabled"},
                  ]}
                />
              </Field>
            )}
            <Advanced key={source.key} defaultOpen={false}>
              <Field label={i18next.t("provider:Type")}>
                <SimpleSelect
                  value={form.type}
                  onChange={value => setFormField("type", value)}
                  options={providerTypeOptions}
                />
              </Field>
              {source.key === customSource ? null : (
                <Field label={i18next.t("provider:Base URL")} htmlFor="provider-base-url">
                  <SearchSelect
                    allowCustomValue
                    id="provider-base-url"
                    value={form.baseUrl}
                    placeholder={baseUrlPlaceholder(form.type)}
                    options={baseUrlOptions(form.type)}
                    onChange={value => setFormField("baseUrl", value)}
                  />
                </Field>
              )}
              <Field label={i18next.t("provider:Upstream API")} hint={i18next.t("provider:Upstream API hint")}>
                <SimpleSelect
                  value={form.protocol ?? ""}
                  onChange={value => setFormField("protocol", value)}
                  options={wireApiOptions(i18next.t("provider:From the type"))}
                />
              </Field>
              <Field
                label={i18next.t("provider:Authentication")}
                hint={usesClientAuth(form) ? i18next.t("provider:Client auth hint") : undefined}
              >
                <SimpleSelect
                  value={form.authMode}
                  // The stored key is meaningless once the caller's own is forwarded.
                  onChange={value => setForm(prev => ({...prev, authMode: value, apiKey: ""}))}
                  options={authModeOptions(form, key => i18next.t(key))}
                />
              </Field>
              <ProviderIconField provider={form} onChange={value => setFormField("icon", value)} />
            </Advanced>
          </>
        )}
      </FormDialog>
    </PageContainer>
  );
}
