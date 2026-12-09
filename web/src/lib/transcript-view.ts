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

import type {AgentMessage} from "@/types";

export type TranscriptView = "all" | "chat" | "tools";

// The original position of each message is kept so a message has the same
// number in every view.
export function transcriptView(messages: AgentMessage[], view: TranscriptView) {
  if (view === "all") {
    return {messages, numbers: messages.map((_, index) => index)};
  }
  const kept: AgentMessage[] = [];
  const numbers: number[] = [];
  messages.forEach((message, index) => {
    if (view === "chat" && message.role !== "user" && message.role !== "assistant") {
      return;
    }
    const blocks = message.blocks.filter(block => view === "chat"
      ? block.kind === "text" || block.kind === "image"
      : block.kind === "toolUse" || block.kind === "toolResult");
    if (blocks.length > 0) {
      kept.push({...message, blocks});
      numbers.push(index);
    }
  });
  return {messages: kept, numbers};
}
