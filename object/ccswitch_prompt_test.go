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

package object

import (
	"database/sql"
	"os"
	"path/filepath"
	"testing"

	"github.com/apache/casbin-gateway/agentconfig"
)

func TestImportCcSwitchPromptPresets(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("USERPROFILE", home)
	dir := filepath.Join(home, ".cc-switch")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		t.Fatal(err)
	}
	db, err := sql.Open("sqlite", filepath.Join(dir, "cc-switch.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	_, err = db.Exec(`CREATE TABLE prompts (id TEXT, app_type TEXT, name TEXT, content TEXT, enabled INTEGER);
		INSERT INTO prompts VALUES
		('active', 'claude', 'Review', '# Active in CC Switch', 1),
		('inactive', 'future-app', 'Review', '# Inactive in CC Switch', 0),
		('unselected', 'claude', 'Unselected', '# Do not import', 0)`)
	if err != nil {
		t.Fatal(err)
	}

	found, err := ScanCcSwitch("", "")
	if err != nil {
		t.Fatal(err)
	}
	preview := map[string]*CcSwitchPrompt{}
	for _, prompt := range found.Prompts {
		preview[prompt.Key] = prompt
	}
	active, inactive := preview["claude/active"], preview["future-app/inactive"]
	if len(preview) != 3 || active == nil || !active.Enabled || inactive == nil || inactive.Enabled {
		t.Fatalf("unexpected prompt preview: %+v", found.Prompts)
	}
	original := agentconfig.PromptPreset{Name: "Review", Content: "# Gateway preset"}
	if _, err := agentconfig.CreatePromptPreset("", original); err != nil {
		t.Fatal(err)
	}
	selection := &CcSwitchSelection{PromptPresets: []string{active.Key, inactive.Key}}
	result, err := ImportCcSwitch("", selection)
	if err != nil {
		t.Fatal(err)
	}
	if len(result.PromptPresets) != 2 || len(result.Prompts) != 0 {
		t.Fatalf("unexpected import result: %+v", result)
	}
	for _, item := range result.PromptPresets {
		if item.Action != agentconfig.ActionCreate {
			t.Fatalf("unexpected outcome: %+v", item)
		}
	}

	presets, err := agentconfig.PromptPresets("")
	if err != nil || len(presets) != 3 || presets[0] != original {
		t.Fatalf("imported presets = %+v, %v", presets, err)
	}
	path := filepath.Join(home, ".claude", "CLAUDE.md")
	if _, err := os.Stat(path); !os.IsNotExist(err) {
		t.Fatalf("preset import touched the instruction file: %v", err)
	}

	selection.Prompts = []string{active.Key}
	result, err = ImportCcSwitch("", selection)
	if err != nil {
		t.Fatal(err)
	}
	if len(result.PromptPresets) != 2 || len(result.Prompts) == 0 {
		t.Fatalf("unexpected reimport result: %+v", result)
	}
	for _, item := range result.PromptPresets {
		if item.Action != agentconfig.ActionSkip {
			t.Fatalf("unexpected repeated import outcome: %+v", item)
		}
	}
	if raw, err := os.ReadFile(path); err != nil || string(raw) != active.Content {
		t.Fatalf("instruction file = %q, %v", raw, err)
	}
}
