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
import {SquareTerminal} from "lucide-react";
import i18next from "i18next";

import * as AgentBackend from "@/backend/AgentBackend";
import * as Setting from "@/Setting";
import {Button} from "@/components/ui/button";
import {SimpleTooltip} from "@/components/ui/tooltip";
import type {AgentSession} from "@/types";

// Opens a console window on the Gateway host and resumes the session there.
export function ResumeSessionButton({session, compact = false, className}: {
  session: Pick<AgentSession, "agent" | "sessionKey">;
  compact?: boolean;
  className?: string;
}) {
  const [opening, setOpening] = React.useState(false);
  const label = i18next.t("agent:Open in terminal");

  const resume = async() => {
    setOpening(true);
    try {
      const result = await AgentBackend.resumeAgentSession(session.agent, session.sessionKey);
      if (result.status === "ok") {
        Setting.showMessage("success", i18next.t("agent:Opened a terminal to resume this session"));
      } else {
        Setting.showMessage("error", `${i18next.t("agent:Failed to open a terminal")}: ${result.msg}`);
      }
    } catch (failure) {
      Setting.showMessage("error", `${i18next.t("agent:Failed to open a terminal")}: ${String(failure)}`);
    } finally {
      setOpening(false);
    }
  };

  if (compact) {
    return (
      <SimpleTooltip title={label}>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className={className}
          loading={opening}
          onClick={() => void resume()}
          aria-label={label}
        >
          <SquareTerminal className="size-3.5" />
        </Button>
      </SimpleTooltip>
    );
  }

  return (
    <Button type="button" variant="outline" size="sm" className={className} loading={opening} onClick={() => void resume()}>
      <SquareTerminal />
      {label}
    </Button>
  );
}
