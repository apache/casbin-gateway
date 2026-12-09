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

export type TranscriptQuestion = {number: number; preview: string};

// Agents put context of their own into user messages, wrapped in tags such as
// <system-reminder> or <environment_context>. HTML tags have no "-" or "_", so
// a question that starts with real markup is kept.
const contextBlocks = /^(\s*<([a-z]+[-_][\w-]*)\b[^>]*>[\s\S]*?<\/\2>)+/i;
const contextNotes = ["Caveat: The messages below", "This session is being continued", "[Request interrupted by user"];

/** The questions the user typed, by their position in the transcript. */
export function transcriptOutline(messages: AgentMessage[]): TranscriptQuestion[] {
  const questions: TranscriptQuestion[] = [];
  messages.forEach((message, number) => {
    if (message.role !== "user") {
      return;
    }
    const text = message.blocks
      .filter(block => block.kind === "text")
      .map(block => block.text ?? "")
      .join("\n")
      .replace(contextBlocks, "")
      .replace(/\s+/g, " ")
      .trim();
    if (contextNotes.some(note => text.startsWith(note))) {
      return;
    }
    if (text || message.blocks.some(block => block.kind === "image")) {
      const characters = Array.from(text);
      questions.push({number, preview: characters.length > 120 ? characters.slice(0, 120).join("") + "…" : text});
    }
  });
  return questions;
}
