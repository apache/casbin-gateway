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

const contextPreambles = [
  "<environment_context>", "<environment_details>", "<system-reminder>",
  "Here is a list of plugins", "Caveat:", "This session is being continued",
];

export function transcriptOutline(messages: AgentMessage[]) {
  return messages.flatMap((message, index) => {
    if (message.role !== "user") {
      return [];
    }
    let text = message.blocks.filter(block => block.kind === "text").map(block => block.text ?? "").join("\n").trim();
    text = text.replace(/^(?:<(environment_context|environment_details|system-reminder)>[\s\S]*?<\/\1>\s*)+/, "").trim();
    if (contextPreambles.some(prefix => text.startsWith(prefix))) {
      return [];
    }
    text = text.replace(/\s+/g, " ");
    if (!text && !message.blocks.some(block => block.kind === "image")) {
      return [];
    }
    const preview = text.match(/^.{0,160}/u)?.[0] ?? "";
    return [{index, preview: preview.length < text.length ? preview + "…" : preview}];
  });
}
