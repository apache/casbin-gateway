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
import {List} from "lucide-react";
import i18next from "i18next";

import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {Popover, PopoverContent, PopoverTrigger} from "@/components/ui/popover";
import {transcriptOutline} from "@/lib/transcript-outline";
import type {AgentMessage} from "@/types";

export function TranscriptOutline({messages, onNavigate}: {messages: AgentMessage[]; onNavigate: (index: number) => void}) {
  const [open, setOpen] = React.useState(false);
  const countId = React.useId();
  const target = React.useRef<number>();
  const questions = React.useMemo(() => transcriptOutline(messages), [messages]);
  const label = i18next.t("agent:Conversation outline");
  if (questions.length === 0) {
    return null;
  }
  return (
    <Popover open={open} onOpenChange={value => {
      if (value) target.current = undefined;
      setOpen(value);
    }}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" aria-label={label} aria-describedby={countId}>
          <List />
          {label}
          <Badge id={countId} variant="muted">{questions.length}</Badge>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[min(24rem,calc(100vw-2rem))] p-2"
        aria-label={label}
        onCloseAutoFocus={event => {
          if (target.current !== undefined) {
            event.preventDefault();
            onNavigate(target.current);
            target.current = undefined;
          }
        }}
      >
        <h3 className="px-2 py-1 text-sm font-medium">{label}</h3>
        <nav aria-label={label} className="scrollbar-thin grid max-h-72 grid-cols-1 gap-1 overflow-y-auto">
          {questions.map((question, position) => {
            const title = question.preview || i18next.t("agent:Image question");
            const number = i18next.t("agent:Question {number}").replace("{number}", String(position + 1));
            return (
              <button
                type="button"
                key={question.index}
                aria-label={`${number}: ${title}`}
                className="hover:bg-muted focus-visible:bg-muted flex min-w-0 w-full items-start gap-2 rounded-md p-2 text-left text-sm break-words outline-none"
                onClick={() => {
                  target.current = question.index;
                  setOpen(false);
                }}
              >
                <span className="text-muted-foreground shrink-0 tabular-nums">{position + 1}.</span>
                <span className="min-w-0 line-clamp-2">{title}</span>
              </button>
            );
          })}
        </nav>
      </PopoverContent>
    </Popover>
  );
}
