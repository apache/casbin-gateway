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
import {Bookmark, Folder, Layers, Play, Plus, RefreshCw, Trash2} from "lucide-react";
import i18next from "i18next";

import * as AgentBackend from "@/backend/AgentBackend";
import type {WorkspaceSnapshot} from "@/backend/AgentBackend";
import * as Setting from "@/Setting";
import {ConfirmDialog} from "@/components/shared/confirm-dialog";
import {MessageAlert} from "@/components/ui/alert";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger} from "@/components/ui/dialog";
import {Input} from "@/components/ui/input";

function providerLabel(id: string) {
  const slash = id.indexOf("/");
  return slash >= 0 ? id.slice(slash + 1) : id;
}

export function WorkspaceSnapshotsDialog({onApplied}: {onApplied: () => void}) {
  const [open, setOpen] = React.useState(false);
  const [snapshots, setSnapshots] = React.useState<WorkspaceSnapshot[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [busyName, setBusyName] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const [displayName, setDisplayName] = React.useState("");
  const [projectDir, setProjectDir] = React.useState("");
  const [description, setDescription] = React.useState("");

  const load = React.useCallback(async() => {
    setLoading(true);
    setError(null);
    try {
      const response = await AgentBackend.getWorkspaceSnapshots();
      if (response.status === "ok") {
        setSnapshots(response.data ?? []);
      } else {
        setError(response.msg || i18next.t("agent:Failed to load workspace snapshots"));
      }
    } catch (failure) {
      setError(String(failure));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (open) {
      void load();
    }
  }, [open, load]);

  const capture = async() => {
    const trimmed = displayName.trim();
    if (!trimmed) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await AgentBackend.saveWorkspaceSnapshot({
        displayName: trimmed,
        projectDir: projectDir.trim(),
        description: description.trim(),
      });
      if (response.status === "ok") {
        setSnapshots(response.data ?? []);
        setDisplayName("");
        setProjectDir("");
        setDescription("");
        Setting.showMessage("success", i18next.t("agent:Workspace snapshot saved"));
      } else {
        setError(response.msg || i18next.t("agent:Failed to save workspace snapshot"));
      }
    } catch (failure) {
      setError(String(failure));
    } finally {
      setSaving(false);
    }
  };

  const recapture = async(snapshot: WorkspaceSnapshot) => {
    setBusyName(snapshot.name);
    setError(null);
    try {
      const response = await AgentBackend.saveWorkspaceSnapshot({
        name: snapshot.name,
        displayName: snapshot.displayName,
        projectDir: snapshot.projectDir,
        description: snapshot.description,
      });
      if (response.status === "ok") {
        setSnapshots(response.data ?? []);
        Setting.showMessage("success", i18next.t("agent:Workspace snapshot updated"));
      } else {
        setError(response.msg || i18next.t("agent:Failed to save workspace snapshot"));
      }
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusyName(null);
    }
  };

  const apply = async(snapshot: WorkspaceSnapshot) => {
    setBusyName(snapshot.name);
    setError(null);
    try {
      const response = await AgentBackend.applyWorkspaceSnapshot(snapshot.name);
      if (response.status === "ok" && response.data) {
        if (response.data.errors && response.data.errors.length > 0) {
          setError(response.data.errors.join("; "));
        } else {
          Setting.showMessage(
            "success",
            i18next.t("agent:Workspace snapshot applied").replace("{count}", String(response.data.applied)),
          );
          setOpen(false);
        }
        onApplied();
      } else {
        setError(response.msg || i18next.t("agent:Failed to apply workspace snapshot"));
      }
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusyName(null);
    }
  };

  const remove = async(snapshot: WorkspaceSnapshot) => {
    setBusyName(snapshot.name);
    setError(null);
    try {
      const response = await AgentBackend.deleteWorkspaceSnapshot(snapshot.name);
      if (response.status === "ok") {
        setSnapshots(response.data ?? []);
        Setting.showMessage("success", i18next.t("agent:Workspace snapshot deleted"));
      } else {
        setError(response.msg || i18next.t("agent:Failed to delete workspace snapshot"));
      }
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusyName(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline">
          <Layers />
          {i18next.t("agent:Snapshots")}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Layers className="size-4" />
            {i18next.t("agent:Workspace snapshots")}
          </DialogTitle>
          <DialogDescription>
            {i18next.t("agent:Workspace snapshots hint")}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {error ? <MessageAlert title={error} /> : null}

          <div className="space-y-2 rounded-lg border p-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Input
                value={displayName}
                onChange={event => setDisplayName(event.target.value)}
                placeholder={i18next.t("agent:Snapshot name placeholder")}
              />
              <Input
                value={projectDir}
                onChange={event => setProjectDir(event.target.value)}
                placeholder={i18next.t("agent:Project directory optional")}
                className="font-mono text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={description}
                onChange={event => setDescription(event.target.value)}
                placeholder={i18next.t("agent:Snapshot note optional")}
                className="min-w-0 flex-1"
              />
              <Button
                type="button"
                size="sm"
                onClick={() => void capture()}
                loading={saving}
                disabled={displayName.trim() === ""}
              >
                <Plus className="size-3.5" />
                {i18next.t("agent:Capture current setup")}
              </Button>
            </div>
          </div>

          {!loading && snapshots.length === 0 ? (
            <p className="text-muted-foreground py-4 text-center text-sm">
              {i18next.t("agent:No workspace snapshots yet")}
            </p>
          ) : null}

          {snapshots.length > 0 ? (
            <div className="max-h-80 divide-y overflow-y-auto rounded-lg border">
              {snapshots.map(snapshot => {
                const busy = busyName === snapshot.name;
                return (
                  <div key={snapshot.name} className="space-y-2 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Bookmark className="text-muted-foreground size-3.5 shrink-0" />
                          <span className="font-medium">{snapshot.displayName}</span>
                          <Badge variant="muted">
                            {i18next.t("agent:{count} agents").replace("{count}", String(snapshot.routes.length))}
                          </Badge>
                        </div>
                        {snapshot.projectDir ? (
                          <div className="text-muted-foreground flex items-center gap-1.5 font-mono text-xs">
                            <Folder className="size-3 shrink-0" />
                            <span className="truncate" title={snapshot.projectDir}>{snapshot.projectDir}</span>
                          </div>
                        ) : null}
                        {snapshot.description ? (
                          <p className="text-muted-foreground text-xs">{snapshot.description}</p>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Button
                          type="button"
                          size="xs"
                          onClick={() => void apply(snapshot)}
                          loading={busy}
                          disabled={busyName !== null || snapshot.routes.length === 0}
                        >
                          <Play className="size-3" />
                          {i18next.t("agent:Apply")}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => void recapture(snapshot)}
                          disabled={busyName !== null}
                          title={i18next.t("agent:Overwrite with current setup")}
                        >
                          <RefreshCw className="size-3" />
                        </Button>
                        <ConfirmDialog
                          title={i18next.t("agent:Delete workspace snapshot?")}
                          description={i18next.t("agent:Delete workspace snapshot confirm").replace("{name}", snapshot.displayName)}
                          confirmText={i18next.t("general:Delete")}
                          variant="destructive"
                          onConfirm={() => remove(snapshot)}
                        >
                          <Button type="button" variant="ghost" size="icon-xs" disabled={busyName !== null} aria-label={i18next.t("general:Delete")}>
                            <Trash2 className="size-3.5" />
                          </Button>
                        </ConfirmDialog>
                      </div>
                    </div>

                    {snapshot.routes.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {snapshot.routes.map(route => (
                          <Badge key={route.agentId} variant="outline" className="font-mono text-[11px]">
                            {route.agentId} → {providerLabel(route.provider || "-")} ({route.mode || "gateway"})
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
