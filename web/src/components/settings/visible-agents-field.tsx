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
import {Bot} from "lucide-react";
import i18next from "i18next";

import * as AgentBackend from "@/backend/AgentBackend";
import {AgentIcon} from "@/components/AgentIcon";
import {Field} from "@/components/shared/form-dialog";
import {Switch} from "@/components/ui/switch";
import type {AgentCatalogEntry} from "@/types";

function parseHidden(raw: string): Set<string> {
  return new Set(
    raw
      .split(",")
      .map(item => item.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function VisibleAgentsField({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const [catalog, setCatalog] = React.useState<AgentCatalogEntry[]>([]);

  React.useEffect(() => {
    let active = true;
    void AgentBackend.getAgentCatalog(true).then(response => {
      if (active && response.status === "ok" && Array.isArray(response.data)) {
        setCatalog(response.data);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const hidden = React.useMemo(() => parseHidden(value ?? ""), [value]);

  const toggle = (agentId: string, visible: boolean) => {
    const next = parseHidden(value ?? "");
    const key = agentId.toLowerCase();
    if (visible) {
      next.delete(key);
    } else {
      next.add(key);
    }
    onChange(Array.from(next).sort().join(","));
  };

  if (catalog.length === 0) {
    return null;
  }

  return (
    <div className="md:col-span-2">
      <Field
        label={i18next.t("setting:Visible agents")}
        hint={i18next.t("setting:Visible agents hint")}
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {catalog.map(entry => {
            const isVisible = !hidden.has(entry.agentId.toLowerCase());
            return (
              <label
                key={entry.agentId}
                className="flex cursor-pointer items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <AgentIcon agent={entry.agentId} fallback={<Bot className="size-4" />} size={16} />
                  <span className="truncate">{entry.name || entry.agentId}</span>
                </span>
                <Switch
                  checked={isVisible}
                  onCheckedChange={checked => toggle(entry.agentId, checked)}
                />
              </label>
            );
          })}
        </div>
      </Field>
    </div>
  );
}
