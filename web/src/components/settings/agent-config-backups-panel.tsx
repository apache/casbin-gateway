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
import {FileCode2, History, RefreshCw, Trash2} from "lucide-react";
import i18next from "i18next";

import * as BackupBackend from "@/backend/BackupBackend";
import * as Setting from "@/Setting";
import {ConfirmDialog} from "@/components/shared/confirm-dialog";
import {MessageAlert} from "@/components/ui/alert";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from "@/components/ui/card";
import type {AgentConfigBackup} from "@/types";

function formatSize(bytes: number) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function AgentConfigBackupsPanel() {
  const [backups, setBackups] = React.useState<AgentConfigBackup[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async() => {
    setLoading(true);
    setError(null);
    try {
      const result = await BackupBackend.getAgentConfigBackups();
      if (result.status === "ok") {
        setBackups(result.data ?? []);
      } else {
        setError(result.msg || i18next.t("setting:Failed to load original agent config backups"));
      }
    } catch (failure) {
      setError(String(failure));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const restore = async(backup: AgentConfigBackup) => {
    setBusyId(backup.id);
    try {
      const result = await BackupBackend.restoreAgentConfigBackup(backup.id);
      if (result.status === "ok") {
        setBackups(result.data ?? []);
        Setting.showMessage("success", i18next.t("setting:Original config file restored"));
      } else {
        Setting.showMessage("error", `${i18next.t("setting:Failed to restore original config file")}: ${result.msg}`);
      }
    } catch (failure) {
      Setting.showMessage("error", `${i18next.t("setting:Failed to restore original config file")}: ${String(failure)}`);
    } finally {
      setBusyId(null);
    }
  };

  const remove = async(backup: AgentConfigBackup) => {
    setBusyId(backup.id);
    try {
      const result = await BackupBackend.deleteAgentConfigBackup(backup.id);
      if (result.status === "ok") {
        setBackups(result.data ?? []);
        Setting.showMessage("success", i18next.t("setting:Original config backup deleted"));
      } else {
        Setting.showMessage("error", `${i18next.t("setting:Failed to delete original config backup")}: ${result.msg}`);
      }
    } catch (failure) {
      Setting.showMessage("error", `${i18next.t("setting:Failed to delete original config backup")}: ${String(failure)}`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-base">
            <FileCode2 className="size-4" />
            {i18next.t("setting:Original agent config backups")}
          </CardTitle>
          <CardDescription>
            {i18next.t("setting:Original agent config backups hint")}
          </CardDescription>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => void load()} loading={loading}>
          <RefreshCw />
          {i18next.t("general:Refresh")}
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? <MessageAlert title={error} /> : null}
        {!loading && backups.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            {i18next.t("setting:No original agent config backups yet")}
          </p>
        ) : null}
        {backups.length > 0 ? (
          <div className="divide-y rounded-lg border">
            {backups.map(backup => {
              const busy = busyId === backup.id;
              return (
                <div key={backup.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-medium">{backup.fileName}</span>
                      {!backup.exists ? (
                        <Badge variant="warning">{i18next.t("setting:Missing on disk")}</Badge>
                      ) : backup.differs ? (
                        <Badge variant="info">{i18next.t("setting:Modified")}</Badge>
                      ) : (
                        <Badge variant="muted">{i18next.t("setting:Matches original")}</Badge>
                      )}
                      <span className="text-muted-foreground text-xs">{formatSize(backup.size)}</span>
                      <span className="text-muted-foreground text-xs">{new Date(backup.capturedAt).toLocaleString()}</span>
                    </div>
                    <p className="text-muted-foreground truncate font-mono text-xs" title={backup.path}>
                      {backup.path}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <ConfirmDialog
                      title={i18next.t("setting:Restore original config file?")}
                      description={i18next.t("setting:Restore original config file confirm").replace("{path}", backup.path)}
                      confirmText={i18next.t("setting:Restore")}
                      variant="default"
                      onConfirm={() => restore(backup)}
                    >
                      <Button type="button" variant="outline" size="sm" loading={busy} disabled={busyId !== null}>
                        <History />
                        {i18next.t("setting:Restore")}
                      </Button>
                    </ConfirmDialog>
                    <ConfirmDialog
                      title={i18next.t("setting:Delete original config backup?")}
                      description={i18next.t("setting:Delete original config backup confirm").replace("{path}", backup.path)}
                      confirmText={i18next.t("general:Delete")}
                      variant="destructive"
                      onConfirm={() => remove(backup)}
                    >
                      <Button type="button" variant="ghost" size="icon-sm" disabled={busyId !== null} aria-label={i18next.t("general:Delete")}>
                        <Trash2 className="size-4" />
                      </Button>
                    </ConfirmDialog>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
