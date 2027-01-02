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
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/BurntSushi/toml"
	"github.com/apache/casbin-gateway/conf"
)

// CommonConfig holds a shared configuration snippet merged into an agent's
// native config file across provider switches.
type CommonConfig struct {
	AgentId   string `json:"agentId"`
	Label     string `json:"label"`
	Format    string `json:"format"`
	Content   string `json:"content"`
	Enabled   bool   `json:"enabled"`
	UpdatedAt string `json:"updatedAt,omitempty"`
}

type commonConfigSpec struct {
	agentId string
	label   string
	format  string
}

var commonConfigSpecs = []commonConfigSpec{
	{agentId: "claude-code", label: "Claude Code", format: "json"},
	{agentId: "codex-cli", label: "Codex CLI", format: "toml"},
	{agentId: "gemini-cli", label: "Gemini CLI", format: "json"},
}

func commonConfigSpecFor(agentId string) (commonConfigSpec, bool) {
	for _, spec := range commonConfigSpecs {
		if spec.agentId == agentId {
			return spec, true
		}
	}
	return commonConfigSpec{}, false
}

func commonConfigDir() string {
	return filepath.Join(conf.GetAgentPatchStateDir(), "common-configs")
}

func commonConfigPath(agentId string) string {
	return filepath.Join(commonConfigDir(), agentId+".json")
}

// ListCommonConfigs returns all supported agents and their saved common snippets.
func ListCommonConfigs() ([]CommonConfig, error) {
	result := make([]CommonConfig, 0, len(commonConfigSpecs))
	for _, spec := range commonConfigSpecs {
		item, err := loadCommonConfig(spec)
		if err != nil {
			return nil, err
		}
		result = append(result, item)
	}
	return result, nil
}

func loadCommonConfig(spec commonConfigSpec) (CommonConfig, error) {
	item := CommonConfig{
		AgentId: spec.agentId,
		Label:   spec.label,
		Format:  spec.format,
	}
	raw, err := os.ReadFile(commonConfigPath(spec.agentId))
	if os.IsNotExist(err) {
		return item, nil
	}
	if err != nil {
		return item, err
	}
	if err := json.Unmarshal(raw, &item); err != nil {
		return item, err
	}
	item.AgentId = spec.agentId
	item.Label = spec.label
	item.Format = spec.format
	return item, nil
}

// ValidateCommonConfig checks that content is valid JSON or TOML for the agent.
func ValidateCommonConfig(agentId string, content string) error {
	spec, ok := commonConfigSpecFor(agentId)
	if !ok {
		return fmt.Errorf("common config is not supported for agent %q", agentId)
	}
	trimmed := strings.TrimSpace(content)
	if trimmed == "" {
		return nil
	}
	switch spec.format {
	case "json":
		var parsed map[string]any
		if err := json.Unmarshal([]byte(trimmed), &parsed); err != nil {
			return fmt.Errorf("invalid JSON: %w", err)
		}
		if parsed == nil {
			return errors.New("JSON snippet must be an object")
		}
	case "toml":
		var parsed map[string]any
		if _, err := toml.Decode(trimmed, &parsed); err != nil {
			return fmt.Errorf("invalid TOML: %w", err)
		}
	}
	return nil
}

// SaveCommonConfig validates and persists one agent's common config snippet.
func SaveCommonConfig(agentId string, content string, enabled bool) (*CommonConfig, error) {
	spec, ok := commonConfigSpecFor(agentId)
	if !ok {
		return nil, fmt.Errorf("common config is not supported for agent %q", agentId)
	}
	if err := ValidateCommonConfig(agentId, content); err != nil {
		return nil, err
	}
	if err := os.MkdirAll(commonConfigDir(), 0o700); err != nil {
		return nil, err
	}

	item := CommonConfig{
		AgentId:   spec.agentId,
		Label:     spec.label,
		Format:    spec.format,
		Content:   content,
		Enabled:   enabled,
		UpdatedAt: time.Now().UTC().Format(time.RFC3339),
	}
	data, err := json.MarshalIndent(item, "", "  ")
	if err != nil {
		return nil, err
	}
	if err := os.WriteFile(commonConfigPath(spec.agentId), append(data, '\n'), 0o600); err != nil {
		return nil, err
	}
	return &item, nil
}

// ApplyCommonConfig merges the enabled common snippet for target into its live
// native config file, preserving Gateway-managed routing keys.
func ApplyCommonConfig(target Target) error {
	writerMutex.Lock()
	defer writerMutex.Unlock()
	return applyCommonConfigLocked(target)
}

func applyCommonConfigLocked(target Target) error {
	spec, ok := commonConfigSpecFor(target.AgentId)
	if !ok {
		return nil
	}
	item, err := loadCommonConfig(spec)
	if err != nil || !item.Enabled || strings.TrimSpace(item.Content) == "" {
		return err
	}

	switch target.AgentId {
	case "claude-code":
		path, err := (claudeCodeWriter{}).configPath(target)
		if err != nil {
			return err
		}
		return mergeJSONConfigFile(path, item.Content, map[string]map[string]bool{
			"env": {
				"ANTHROPIC_BASE_URL":   true,
				"ANTHROPIC_AUTH_TOKEN": true,
				"ANTHROPIC_API_KEY":    true,
				"ANTHROPIC_MODEL":      true,
			},
		})
	case "gemini-cli":
		_, settingsPath, err := (geminiWriter{}).paths(target)
		if err != nil {
			return err
		}
		return mergeJSONConfigFile(settingsPath, item.Content, nil)
	case "codex-cli":
		configPath, _, err := (codexWriter{}).paths(target)
		if err != nil {
			return err
		}
		return mergeCodexTOMLConfigFile(configPath, item.Content)
	default:
		return nil
	}
}

func mergeJSONConfigFile(path string, snippet string, protectedNested map[string]map[string]bool) error {
	var overlay map[string]any
	if err := json.Unmarshal([]byte(snippet), &overlay); err != nil {
		return err
	}
	config, _, err := readJSON(path)
	if err != nil {
		return err
	}
	mergeJSONMaps(config, overlay, protectedNested, "")

	data, err := encodeJSON(config)
	if err != nil {
		return err
	}
	changes := &txn{}
	defer changes.abort()
	if err := changes.write(path, data); err != nil {
		return err
	}
	return changes.commit()
}

func mergeJSONMaps(dst map[string]any, src map[string]any, protectedNested map[string]map[string]bool, parent string) {
	for key, value := range src {
		if parent != "" && protectedNested != nil {
			if blocked, ok := protectedNested[parent]; ok && blocked[key] {
				continue
			}
		}
		srcMap, srcIsMap := value.(map[string]any)
		dstMap, dstIsMap := dst[key].(map[string]any)
		if srcIsMap && dstIsMap {
			mergeJSONMaps(dstMap, srcMap, protectedNested, key)
			continue
		}
		dst[key] = value
	}
}

func mergeCodexTOMLConfigFile(path string, snippet string) error {
	var overlay map[string]any
	if _, err := toml.Decode(snippet, &overlay); err != nil {
		return err
	}
	data, _, _, err := readFile(path)
	if err != nil {
		return err
	}
	text := string(data)

	for key, value := range overlay {
		// Never overwrite Gateway's managed routing keys.
		if key == codexModelProviderKey || key == "model_providers" {
			continue
		}
		if table, isTable := value.(map[string]any); isTable {
			var buf bytes.Buffer
			if err := toml.NewEncoder(&buf).Encode(map[string]any{key: table}); err != nil {
				return err
			}
			text = tomlCutTable(text, key)
			text = tomlAppend(text, strings.TrimSpace(buf.String()))
			continue
		}
		encoded, err := encodeTOMLScalar(value)
		if err != nil {
			return err
		}
		text = tomlSetRootKey(text, key, encoded)
	}

	changes := &txn{}
	defer changes.abort()
	if err := changes.write(path, []byte(tomlTidy(text))); err != nil {
		return err
	}
	return changes.commit()
}

func encodeTOMLScalar(value any) (string, error) {
	var buf bytes.Buffer
	if err := toml.NewEncoder(&buf).Encode(map[string]any{"k": value}); err != nil {
		return "", err
	}
	line := strings.TrimSpace(buf.String())
	_, right, ok := strings.Cut(line, "=")
	if !ok {
		return "", fmt.Errorf("cannot encode TOML value %v", value)
	}
	return strings.TrimSpace(right), nil
}
