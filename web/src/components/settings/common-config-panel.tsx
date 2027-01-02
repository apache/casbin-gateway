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
import {FileJson2, Play, Save} from "lucide-react";
import i18next from "i18next";

import * as AgentBackend from "@/backend/AgentBackend";
import type {CommonConfig} from "@/backend/AgentBackend";
import * as Setting from "@/Setting";
import {MessageAlert} from "@/components/ui/alert";
import {Button} from "@/components/ui/button";
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from "@/components/ui/card";
import {Label} from "@/components/ui/label";
import {Switch} from "@/components/ui/switch";
import {Tabs, TabsList, TabsTrigger} from "@/components/ui/tabs";
import {Textarea} from "@/components/ui/textarea";

function placeholderFor(format: "json" | "toml") {
  if (format === "toml") {
    return "approval_policy = \"on-request\"\nsandbox_mode = \"workspace-write\"";
  }
  return "{\n  \"includeCoAuthoredBy\": false\n}";
}

export function CommonConfigPanel() {
  const [items, setItems] = React.useState<CommonConfig[]>([]);
  const [selectedId, setSelectedId] = React.useState("claude-code");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    void AgentBackend.getCommonConfigs().then(response => {
      if (!active) {
        return;
      }
      if (response.status === "ok" && Array.isArray(response.data)) {
        setItems(response.data);
        if (response.data.length > 0) {
          setSelectedId(current =>
            response.data!.some(item => item.agentId === current) ? current : response.data![0].agentId,
          );
        }
      } else {
        setError(response.msg || i18next.t("setting:Failed to load common config snippets"));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const current = items.find(item => item.agentId === selectedId);

  const updateCurrent = (patch: Partial<CommonConfig>) => {
    setItems(prev => prev.map(item => (item.agentId === selectedId ? {...item, ...patch} : item)));
  };

  const save = async(applyNow: boolean) => {
    if (!current) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await AgentBackend.saveCommonConfig(current.agentId, current.content, current.enabled, applyNow);
      if (response.status === "ok" && response.data) {
        setItems(prev => prev.map(item => (item.agentId === current.agentId ? response.data! : item)));
        const appliedCount = typeof response.data2 === "number" ? response.data2 : 0;
        Setting.showMessage(
          "success",
          applyNow && appliedCount > 0
            ? i18next.t("setting:Common config saved and applied").replace("{count}", String(appliedCount))
            : i18next.t("setting:Common config saved"),
        );
      } else {
        setError(response.msg || i18next.t("setting:Failed to save common config"));
      }
    } catch (failure) {
      setError(String(failure));
    } finally {
      setSaving(false);
    }
  };

  if (items.length === 0 && !error) {
    return null;
  }

  return (
    <Card>
      <CardHeader className="space-y-1">
        <CardTitle className="flex items-center gap-2 text-base">
          <FileJson2 className="size-4" />
          {i18next.t("setting:Common config snippets")}
        </CardTitle>
        <CardDescription>
          {i18next.t("setting:Common config snippets hint")}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? <MessageAlert title={error} /> : null}
        {current ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Tabs value={selectedId} onValueChange={setSelectedId}>
                <TabsList>
                  {items.map(item => (
                    <TabsTrigger key={item.agentId} value={item.agentId}>
                      {item.label} ({item.format.toUpperCase()})
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <Switch
                  checked={current.enabled}
                  onCheckedChange={checked => updateCurrent({enabled: checked})}
                />
                <Label className="cursor-pointer font-normal">{i18next.t("setting:Enable snippet")}</Label>
              </label>
            </div>

            <Textarea
              rows={7}
              value={current.content}
              onChange={event => updateCurrent({content: event.target.value})}
              placeholder={placeholderFor(current.format)}
              className="font-mono text-xs"
            />

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => void save(false)} loading={saving}>
                <Save className="size-3.5" />
                {i18next.t("general:Save")}
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => void save(true)}
                loading={saving}
                disabled={!current.enabled}
              >
                <Play className="size-3.5" />
                {i18next.t("setting:Save and apply")}
              </Button>
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
