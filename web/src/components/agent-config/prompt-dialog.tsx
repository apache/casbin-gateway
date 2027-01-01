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
import i18next from "i18next";

import * as AgentConfigBackend from "@/backend/AgentConfigBackend";
import * as Setting from "@/Setting";
import {PromptPresets} from "@/components/agent-config/prompt-presets";
import {Loading} from "@/components/shared/loading";
import {Markdown} from "@/components/shared/markdown";
import {CodeBlock, CodeText} from "@/components/shared/misc";
import {MessageAlert} from "@/components/ui/alert";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {Tabs, TabsList, TabsTrigger} from "@/components/ui/tabs";
import {Textarea} from "@/components/ui/textarea";
import {formatBytes, formatModified} from "@/lib/agent-configs";
import {cn} from "@/lib/utils";
import type {AgentConfigDetail, AgentConfigItem} from "@/types";

/** The instruction file on screen, and the agent it belongs to. */
export interface PromptTarget {
  item: AgentConfigItem;
  agentName: string;
}

/** Which pane is on screen when there is only room for one of them. */
type Pane = "edit" | "preview";

/**
 * Edits the instructions one agent reads before every session. The file is
 * loaded when the dialog opens rather than taken from the listing, so a save
 * writes over what is on disk now and not over a stale scan.
 *
 * Instructions are Markdown, so the rendered half is kept beside the source and
 * follows every keystroke: the headings and lists an agent reads are the point
 * of the file, and they are hard to judge from the source alone.
 */
export function PromptDialog({
  target,
  onOpenChange,
  onSaved,
}: {
  target: PromptTarget | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [content, setContent] = React.useState("");
  const [loaded, setLoaded] = React.useState<AgentConfigDetail | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [pane, setPane] = React.useState<Pane>("edit");
  const [error, setError] = React.useState("");
  const [discardOpen, setDiscardOpen] = React.useState(false);
  const [read, setRead] = React.useState(false);
  const [retry, setRetry] = React.useState(0);
  const [conflict, setConflict] = React.useState(false);
  const [diskContent, setDiskContent] = React.useState<string | null>(null);
  const reviewItem = React.useRef<AgentConfigItem>();

  const item = target?.item;
  const file = loaded?.item ?? item;
  const revision = loaded?.revision ?? "";
  const dirty = Boolean(item) && content !== (loaded?.content ?? "");

  React.useEffect(() => {
    if (!dirty) {
      return;
    }
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const requestOpenChange = (open: boolean) => {
    if (saving) {
      return;
    }
    if (!open && dirty) {
      setDiscardOpen(true);
    } else {
      onOpenChange(open);
    }
  };

  React.useEffect(() => {
    if (!item) {
      reviewItem.current = undefined;
      return;
    }

    let current = true;
    const reviewing = reviewItem.current === item;
    if (!reviewing) {
      reviewItem.current = undefined;
      setContent("");
      setLoaded(null);
      setPane("edit");
    }
    setRead(false);
    setDiscardOpen(false);
    setConflict(false);
    setDiskContent(null);
    setError("");
    setLoading(true);
    AgentConfigBackend.getAgentConfigItem(item.agentId, item.owner, item.kind, item.name)
      .then(res => {
        if (!current) {
          return;
        }
        if (res.status === "ok" && res.data?.revision) {
          setRead(true);
          setLoaded(res.data);
          if (reviewing) {
            setDiskContent(res.data.content);
            setPane("preview");
          } else {
            setContent(res.data.content);
          }
          reviewItem.current = undefined;
        } else {
          setError(res.msg || i18next.t("agentConfig:Failed to read this item"));
        }
      })
      .catch(err => current && setError(err.message || String(err)))
      .then(() => current && setLoading(false));

    return () => {
      current = false;
    };
  }, [item, retry]);

  const save = () => {
    if (!item || !read || saving || conflict) {
      return;
    }

    setSaving(true);
    setError("");
    AgentConfigBackend.saveAgentConfigPrompt(item.agentId, item.owner, content, revision)
      .then(res => {
        if (res.status !== "ok") {
          const changed = res.data2 === "prompt_changed";
          setConflict(changed);
          setError(changed ? i18next.t("agentConfig:Instructions changed on disk") : res.msg || i18next.t("agentConfig:Failed to save these instructions"));
          return;
        }
        Setting.showMessage("success", i18next.t("agentConfig:Instructions saved"));
        onSaved();
        onOpenChange(false);
      })
      .catch(err => setError(err.message || String(err)))
      .then(() => setSaving(false));
  };

  return (
    <Dialog open={Boolean(target)} onOpenChange={requestOpenChange}>
      <DialogContent className="flex max-h-[85vh] flex-col gap-3 overflow-hidden sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="truncate">{item?.name}</span>
            <Badge variant="muted">{target?.agentName}</Badge>
          </DialogTitle>
          <DialogDescription>{i18next.t("agentConfig:Prompt editor hint")}</DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="text-muted-foreground">{i18next.t("general:Path")}</span>
              <CodeText copyable>{file?.path}</CodeText>
              {file?.missing ? (
                <Badge variant="muted">{i18next.t("agentConfig:Not written yet")}</Badge>
              ) : (
                <span className="text-muted-foreground">
                  {formatBytes(file?.bytes)}
                  {formatModified(file?.modified) ? ` · ${formatModified(file?.modified)}` : ""}
                </span>
              )}
            </span>

            {/* Both panes fit side by side on a wide screen, so the switch is
                only there for the screens where they do not. */}
            <Tabs value={pane} onValueChange={value => setPane(value as Pane)} className="md:hidden">
              <TabsList>
                <TabsTrigger value="edit">{i18next.t("general:Edit")}</TabsTrigger>
                <TabsTrigger value="preview">{i18next.t(diskContent === null ? "agentConfig:Preview" : "agentConfig:Latest file on disk")}</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          {error ? (
            <MessageAlert
              description={error}
              action={!loading && (conflict || !read) ? (
                <Button variant="outline" onClick={() => {
                  if (conflict) reviewItem.current = item;
                  setRetry(value => value + 1);
                }}>
                  {i18next.t(conflict || reviewItem.current === item ? "agentConfig:Review latest file" : "general:Retry")}
                </Button>
              ) : undefined}
            />
          ) : null}
          {item && read && !loading ? (
            <PromptPresets
              key={JSON.stringify([item.agentId, item.owner, item.name])}
              owner={item.owner}
              content={content}
              dirty={dirty}
              disabled={saving}
              onLoad={setContent}
            />
          ) : null}
          {loading ? (
            <Loading />
          ) : (
            <div className="grid h-[45vh] min-h-32 flex-1 gap-3 md:grid-cols-2">
              <Textarea
                disabled={(!read && reviewItem.current !== item) || saving}
                value={content}
                onChange={event => setContent(event.target.value)}
                spellCheck={false}
                className={cn(
                  "scrollbar-thin h-full min-h-0 resize-none font-mono text-xs",
                  pane === "preview" && "hidden md:block",
                )}
                placeholder={i18next.t("agentConfig:Prompt placeholder")}
              />
              <div
                className={cn(
                  "scrollbar-thin bg-muted/20 h-full min-h-0 overflow-y-auto rounded-md border p-3",
                  pane === "edit" && "hidden md:block",
                )}
              >
                {diskContent !== null ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium">{i18next.t("agentConfig:Latest file on disk")}</span>
                      <Button variant="ghost" size="sm" onClick={() => setDiskContent(null)}>{i18next.t("agentConfig:Preview")}</Button>
                    </div>
                    <p className="text-muted-foreground text-xs">{i18next.t("agentConfig:Compare instructions hint")}</p>
                    <CodeBlock copyable>{diskContent}</CodeBlock>
                  </div>
                ) : content.trim() === "" ? (
                  <p className="text-muted-foreground text-sm">
                    {i18next.t("agentConfig:Nothing to preview yet")}
                  </p>
                ) : (
                  <Markdown content={content} />
                )}
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={() => requestOpenChange(false)}>
            {i18next.t("general:Cancel")}
          </Button>
          <Button onClick={save} disabled={!read || loading || saving || conflict || content === loaded?.content}>
            {i18next.t("general:Save")}
          </Button>
        </DialogFooter>
      </DialogContent>
      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{i18next.t("agentConfig:Discard unsaved instructions?")}</AlertDialogTitle>
            <AlertDialogDescription>{i18next.t("agentConfig:Unsaved instructions hint")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{i18next.t("agentConfig:Keep editing")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => onOpenChange(false)}>{i18next.t("agentConfig:Discard changes")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}
