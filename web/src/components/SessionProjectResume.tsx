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

import i18next from "i18next";

import {CodeBlock, CopyButton} from "@/components/shared/misc";
import {SimpleSelect} from "@/components/shared/simple-select";
import {sessionProjectResumeCommand, type ResumeShell} from "@/lib/agent-sessions";
import type {AgentSession} from "@/types";

export type {ResumeShell} from "@/lib/agent-sessions";

export function SessionProjectResume({session, shell, onShellChange}: {
  session: AgentSession;
  shell?: ResumeShell;
  onShellChange: (shell: ResumeShell) => void;
}) {
  const selectedShell = shell ?? (/^[a-z]:[\\/]|^\\\\/i.test(session.cwd ?? "") ? "powershell" : "bash");
  const command = sessionProjectResumeCommand(session, selectedShell);
  if (!command) {
    return <p className="text-muted-foreground text-sm">{i18next.t("agent:Directory command unavailable")}</p>;
  }
  return (
    <div className="space-y-2 border-t pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">{i18next.t("agent:Enter directory and resume")}</span>
        <SimpleSelect
          aria-label={i18next.t("agent:Resume command shell")}
          className="w-40"
          size="sm"
          value={selectedShell}
          onChange={value => onShellChange(value as ResumeShell)}
          options={[{label: "Bash / zsh", value: "bash"}, {label: "PowerShell", value: "powershell"}]}
        />
      </div>
      <div className="flex min-w-0 items-center gap-2">
        <CodeBlock className="min-w-0 flex-1">{command}</CodeBlock>
        <CopyButton className="shrink-0" size="icon-sm" value={command} label={i18next.t("agent:Copy directory and resume command")} />
      </div>
    </div>
  );
}

