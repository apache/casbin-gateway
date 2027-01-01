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
import {MessageAlert} from "@/components/ui/alert";
import {AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle} from "@/components/ui/alert-dialog";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from "@/components/ui/select";

export function PromptPresets({owner, content, dirty, disabled, onLoad}: {
  owner: string;
  content: string;
  dirty: boolean;
  disabled: boolean;
  onLoad: (content: string) => void;
}) {
  const [presets, setPresets] = React.useState<AgentConfigBackend.PromptPreset[] | null>(null);
  const [selected, setSelected] = React.useState("");
  const [name, setName] = React.useState("");
  const [working, setWorking] = React.useState(false);
  const [error, setError] = React.useState("");
  const [retry, setRetry] = React.useState(0);
  const [confirmation, setConfirmation] = React.useState<"load" | "delete" | null>(null);
  const preset = presets?.find(value => value.name === selected);
  const unavailable = disabled || working || presets === null;

  React.useEffect(() => {
    let current = true;
    setError("");
    AgentConfigBackend.getAgentPromptPresets(owner)
      .then(res => {
        if (!current) {
          return;
        }
        if (res.status === "ok" && res.data) {
          setPresets(res.data);
        } else {
          setError(res.msg || i18next.t("agentConfig:Could not load prompt presets"));
        }
      })
      .catch(err => current && setError(err.message || String(err)));
    return () => {
      current = false;
    };
  }, [owner, retry]);

  const changePresets = async (action: "create" | "delete") => {
    setWorking(true);
    setError("");
    try {
      const newName = name.trim();
      const res = action === "create"
        ? await AgentConfigBackend.createAgentPromptPreset(owner, {name: newName, content})
        : await AgentConfigBackend.deleteAgentPromptPreset(owner, selected);
      if (res.status !== "ok" || !res.data) {
        setError(res.msg || i18next.t("agentConfig:Could not change prompt presets"));
        return;
      }
      setPresets(res.data);
      setSelected(action === "create" ? newName : "");
      if (action === "create") {
        setName("");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setWorking(false);
    }
  };

  const loadPreset = () => {
    if (!preset || preset.content === content) {
      return;
    }
    if (dirty) {
      setConfirmation("load");
    } else {
      onLoad(preset.content);
    }
  };

  return (
    <div className="space-y-2 rounded-md border p-2">
      {error && (
        <MessageAlert
          description={error}
          action={presets === null ? (
            <Button size="sm" variant="outline" onClick={() => setRetry(value => value + 1)}>
              {i18next.t("general:Retry")}
            </Button>
          ) : undefined}
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Select value={selected} onValueChange={setSelected} disabled={unavailable || presets.length === 0}>
          <SelectTrigger className="w-56 max-w-full" aria-label={i18next.t("agentConfig:Prompt presets")}>
            <SelectValue placeholder={i18next.t(presets?.length === 0 ? "agentConfig:No prompt presets" : "agentConfig:Prompt presets")} />
          </SelectTrigger>
          <SelectContent>
            {presets?.map(value => <SelectItem key={value.name} value={value.name}>{value.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button size="sm" variant="outline" disabled={unavailable || !preset || preset.content === content} onClick={loadPreset}>
          {i18next.t("agentConfig:Load into editor")}
        </Button>
        <Button size="sm" variant="ghost" disabled={unavailable || !preset} onClick={() => setConfirmation("delete")}>
          {i18next.t("agentConfig:Delete preset")}
        </Button>
      </div>
      <form className="flex flex-wrap items-center gap-2" onSubmit={event => {
        event.preventDefault();
        if (!unavailable && name.trim()) {
          void changePresets("create");
        }
      }}>
        <Input
          className="h-8 w-56 max-w-full"
          aria-label={i18next.t("agentConfig:Preset name")}
          placeholder={i18next.t("agentConfig:Preset name")}
          value={name}
          onChange={event => setName(event.target.value)}
          disabled={unavailable}
        />
        <Button type="submit" size="sm" variant="outline" disabled={unavailable || !name.trim()}>
          {i18next.t("agentConfig:Save draft as preset")}
        </Button>
      </form>
      <AlertDialog open={confirmation !== null} onOpenChange={open => !open && setConfirmation(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {i18next.t(confirmation === "delete" ? "agentConfig:Delete prompt preset?" : "agentConfig:Replace unsaved instructions?")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmation === "delete"
                ? i18next.t("agentConfig:Delete prompt preset hint", {name: selected})
                : i18next.t("agentConfig:Load prompt preset hint", {name: selected})}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{i18next.t("general:Cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => {
              if (confirmation === "delete") {
                void changePresets("delete");
              } else if (preset) {
                onLoad(preset.content);
              }
            }}>
              {i18next.t(confirmation === "delete" ? "agentConfig:Delete preset" : "agentConfig:Load into editor")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
