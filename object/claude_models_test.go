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
	"testing"

	"github.com/apache/casbin-gateway/agentprovider"
	"github.com/apache/casbin-gateway/ccswitch"
)

func TestCcSwitchClaudeModelBindingsSurviveProviderUpdates(t *testing.T) {
	initSqliteOrmer(t)
	provider, reason := ccSwitchProvider("admin", &ccswitch.Provider{
		Id: "entry", Name: "Claude aliases", App: "claude",
		Settings: `{"env":{"ANTHROPIC_BASE_URL":"https://provider.example","ANTHROPIC_MODEL":"startup",
			"ANTHROPIC_DEFAULT_OPUS_MODEL":"opus","ANTHROPIC_DEFAULT_SONNET_MODEL":"sonnet",
			"ANTHROPIC_DEFAULT_HAIKU_MODEL":"haiku","ANTHROPIC_SMALL_FAST_MODEL":"fast"}}`,
	})
	if provider == nil {
		t.Fatalf("provider import skipped: %s", reason)
	}
	want := agentprovider.ClaudeModels{Opus: "opus", Sonnet: "sonnet", Haiku: "haiku", SmallFast: "fast"}
	if provider.ClaudeModels == nil || *provider.ClaudeModels != want || provider.Models[0] != "startup" {
		t.Fatalf("imported slots %v, models %v", provider.ClaudeModels, provider.Models)
	}
	provider.Status = "disabled"
	if ok, err := AddProvider(provider); err != nil || !ok {
		t.Fatalf("save imported provider: %t, %v", ok, err)
	}

	id := provider.GetId()
	provider.ClaudeModels = nil
	provider.DisplayName = "Renamed by an older client"
	if ok, err := UpdateProvider(id, provider); err != nil || !ok {
		t.Fatalf("save without slot field: %t, %v", ok, err)
	}
	saved, err := GetProviderById(id)
	if err != nil || saved == nil || saved.ClaudeModels == nil || *saved.ClaudeModels != want {
		t.Fatalf("saved provider after older update: %+v, %v", saved, err)
	}
	saved.ClaudeModels = &agentprovider.ClaudeModels{}
	if ok, err := UpdateProvider(id, saved); err != nil || !ok {
		t.Fatalf("clear model slots: %t, %v", ok, err)
	}
	saved, err = GetProviderById(id)
	if err != nil || saved == nil || (saved.ClaudeModels != nil && *saved.ClaudeModels != (agentprovider.ClaudeModels{})) {
		t.Fatalf("saved provider after clearing slots: %+v, %v", saved, err)
	}
}
