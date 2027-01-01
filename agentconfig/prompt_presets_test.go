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

package agentconfig

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestPromptPresetsKeepDraftsSeparateFromAgentInstructions(t *testing.T) {
	home := fakeHome(t)
	t.Setenv("CLAUDE_CONFIG_DIR", filepath.Join(home, ".claude"))
	path := filepath.Join(home, ".claude", "CLAUDE.md")
	writeFileAt(t, path, "# Existing instructions")
	detail, err := ReadDetail("claude-code", "", KindPrompt, "CLAUDE.md")
	if err != nil {
		t.Fatal(err)
	}

	presets, err := PromptPresets("")
	if err != nil || presets == nil || len(presets) != 0 {
		t.Fatalf("initial presets = %+v, %v", presets, err)
	}
	draft := PromptPreset{Name: "  Review  ", Content: "# Review instructions\n"}
	if _, err := CreatePromptPreset("", draft); err != nil {
		t.Fatal(err)
	}
	if _, err := CreatePromptPreset("", PromptPreset{Name: "review", Content: "duplicate"}); err == nil {
		t.Fatal("duplicate preset accepted")
	}
	oversize := PromptPreset{Name: "Oversize", Content: strings.Repeat("x", maxPromptBytes+1)}
	if _, err := CreatePromptPreset("", oversize); err == nil {
		t.Fatal("oversize preset accepted")
	}
	presets, err = PromptPresets("")
	if err != nil || len(presets) != 1 || presets[0] != (PromptPreset{Name: "Review", Content: draft.Content}) {
		t.Fatalf("saved presets = %+v, %v", presets, err)
	}
	if raw, err := os.ReadFile(path); err != nil || string(raw) != detail.Content {
		t.Fatalf("native file after creating preset = %q, %v", raw, err)
	}

	writeFileAt(t, path, "# Edited outside Gateway")
	if _, err := SavePromptIfUnchanged("claude-code", "", presets[0].Content, detail.Revision); !errors.Is(err, ErrPromptChanged) {
		t.Fatalf("applying a preset with a stale revision returned %v", err)
	}
	detail, err = ReadDetail("claude-code", "", KindPrompt, "CLAUDE.md")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := SavePromptIfUnchanged("claude-code", "", presets[0].Content, detail.Revision); err != nil {
		t.Fatal(err)
	}
	if presets, err := DeletePromptPreset("", "Review"); err != nil || len(presets) != 0 {
		t.Fatalf("presets after deletion = %+v, %v", presets, err)
	}
	if raw, err := os.ReadFile(path); err != nil || string(raw) != draft.Content {
		t.Fatalf("native file after applying and deleting preset = %q, %v", raw, err)
	}
}
