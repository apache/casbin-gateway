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

package agentprovider

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestClaudeModelBindingsPreserveOldSwitchState(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("USERPROFILE", home)
	t.Setenv("agentPatchStateDir", filepath.Join(home, "state"))

	target := Target{AgentId: "claude-code"}
	writer := claudeCodeWriter{}
	path, err := writer.configPath(target)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		t.Fatal(err)
	}
	raw := []byte(`{"env":{"ANTHROPIC_BASE_URL":"https://managed.example","ANTHROPIC_DEFAULT_OPUS_MODEL":"native-opus","UNRELATED":"keep"},"permissions":{"allow":[]}}`)
	if err := os.WriteFile(path, raw, 0o600); err != nil {
		t.Fatal(err)
	}
	if err := saveState(target, &state{Previous: map[string]string{"ANTHROPIC_BASE_URL": "https://original.example"}}); err != nil {
		t.Fatal(err)
	}

	endpoint := Endpoint{
		Provider: "admin/managed", BaseUrl: "https://managed.example", Protocol: "anthropic", Mode: ModeDirect,
		Model: "startup-model", ApiKey: "example-credential",
		ClaudeModels: &ClaudeModels{Opus: "provider-opus", Sonnet: "provider-sonnet", Haiku: "provider-haiku", SmallFast: "provider-fast"},
	}
	files, err := Plan(target, endpoint)
	if err != nil {
		t.Fatal(err)
	}
	if len(files) != 1 || strings.Contains(files[0].Preview, endpoint.ApiKey) {
		t.Fatalf("unexpected switch preview: %+v", files)
	}
	if err := Apply(target, endpoint); err != nil {
		t.Fatal(err)
	}
	env, err := writer.envOf(target)
	if err != nil {
		t.Fatal(err)
	}
	session := SessionEnv(target.AgentId, endpoint)
	for key, model := range endpoint.ClaudeModels.Env() {
		if env[key] != model || session[key] != model || !strings.Contains(files[0].Preview, model) {
			t.Errorf("%s: file %v, session %q, planned %q, want %q", key, env[key], session[key], files[0].Preview, model)
		}
	}

	endpoint.ClaudeModels = &ClaudeModels{Sonnet: "second-sonnet"}
	if err := Apply(target, endpoint); err != nil {
		t.Fatal(err)
	}
	env, err = writer.envOf(target)
	if err != nil {
		t.Fatal(err)
	}
	if env["ANTHROPIC_DEFAULT_OPUS_MODEL"] != "native-opus" || env["ANTHROPIC_DEFAULT_SONNET_MODEL"] != "second-sonnet" ||
		env["ANTHROPIC_DEFAULT_HAIKU_MODEL"] != nil || env["ANTHROPIC_SMALL_FAST_MODEL"] != nil {
		t.Fatalf("model slots after switching: %v", env)
	}

	if err := Restore(target); err != nil {
		t.Fatal(err)
	}
	env, err = writer.envOf(target)
	if err != nil {
		t.Fatal(err)
	}
	if len(env) != 3 || env["ANTHROPIC_BASE_URL"] != "https://original.example" ||
		env["ANTHROPIC_DEFAULT_OPUS_MODEL"] != "native-opus" || env["UNRELATED"] != "keep" {
		t.Fatalf("environment after restore: %v", env)
	}
}
