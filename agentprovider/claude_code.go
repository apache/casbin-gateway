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
	"maps"
	"path/filepath"
	"strings"

	"github.com/apache/casbin-gateway/agenthome"
)

// claudeCodeBuiltin is what Claude Code talks to with no endpoint of its own:
// the Anthropic sign-in, whose model the CLI picks by itself.
const claudeCodeBuiltin = "Claude"

// The env keys Gateway owns in settings.json. ANTHROPIC_API_KEY is one of them
// even though a switch never sets it: a key left over from another provider
// would otherwise be sent to the new one.
var claudeCodeKeys = []string{
	"ANTHROPIC_BASE_URL",
	"ANTHROPIC_AUTH_TOKEN",
	"ANTHROPIC_API_KEY",
	"ANTHROPIC_MODEL",
}

// ClaudeModels supplies optional model IDs for Claude Code's model aliases.
type ClaudeModels struct {
	Opus      string `json:"opus,omitempty"`
	Sonnet    string `json:"sonnet,omitempty"`
	Haiku     string `json:"haiku,omitempty"`
	SmallFast string `json:"smallFast,omitempty"`
}

func (models ClaudeModels) Env() map[string]string {
	return map[string]string{
		"ANTHROPIC_DEFAULT_OPUS_MODEL":   models.Opus,
		"ANTHROPIC_DEFAULT_SONNET_MODEL": models.Sonnet,
		"ANTHROPIC_DEFAULT_HAIKU_MODEL":  models.Haiku,
		"ANTHROPIC_SMALL_FAST_MODEL":     models.SmallFast,
	}
}

func ClaudeModelsFromEnv(env map[string]string) *ClaudeModels {
	models := &ClaudeModels{
		Opus:      strings.TrimSpace(env["ANTHROPIC_DEFAULT_OPUS_MODEL"]),
		Sonnet:    strings.TrimSpace(env["ANTHROPIC_DEFAULT_SONNET_MODEL"]),
		Haiku:     strings.TrimSpace(env["ANTHROPIC_DEFAULT_HAIKU_MODEL"]),
		SmallFast: strings.TrimSpace(env["ANTHROPIC_SMALL_FAST_MODEL"]),
	}
	if *models == (ClaudeModels{}) {
		return nil
	}
	return models
}

type claudeCodeWriter struct{}

func init() {
	register(claudeCodeWriter{})
}

func (claudeCodeWriter) AgentId() string { return "claude-code" }

func (claudeCodeWriter) Protocol() string { return "anthropic" }

func (w claudeCodeWriter) Plan(target Target, endpoint Endpoint) ([]File, error) {
	path, err := w.configPath(target)
	if err != nil {
		return nil, err
	}

	preview, err := encodeJSON(map[string]any{"env": w.env(endpoint, true)})
	if err != nil {
		return nil, err
	}
	return []File{{Path: path, Format: "json", Preview: string(preview)}}, nil
}

func (w claudeCodeWriter) Apply(target Target, endpoint Endpoint) (map[string]string, error) {
	changes := &txn{}
	defer changes.abort()
	previous, err := w.stageWithState(target, endpoint, nil, changes)
	if err != nil {
		return nil, err
	}
	return previous, changes.commit()
}

func (w claudeCodeWriter) stageWithState(target Target, endpoint Endpoint, saved *state, changes *txn) (map[string]string, error) {
	path, err := w.configPath(target)
	if err != nil {
		return nil, err
	}
	config, _, err := readJSON(path)
	if err != nil {
		return nil, err
	}

	env := objectAt(config, "env")
	if env == nil {
		env = map[string]any{}
	}
	previous := map[string]string{}
	if saved != nil && saved.Previous != nil {
		previous = maps.Clone(saved.Previous)
	}
	for _, key := range claudeCodeKeys {
		if saved == nil {
			if value, ok := env[key].(string); ok {
				previous[key] = value
			}
		}
		delete(env, key)
	}
	models := ClaudeModels{}
	if endpoint.ClaudeModels != nil {
		models = *endpoint.ClaudeModels
	}
	for key, model := range models.Env() {
		if model == "" {
			restoreClaudeModel(env, previous, key)
			delete(previous, key)
			delete(previous, key+":absent")
			continue
		}
		_, captured := previous[key]
		_, absent := previous[key+":absent"]
		if !captured && !absent {
			if value, ok := env[key].(string); ok {
				previous[key] = value
			} else {
				previous[key+":absent"] = ""
			}
		}
	}
	for key, value := range w.env(endpoint, false) {
		env[key] = value
	}
	config["env"] = env

	data, err := encodeJSON(config)
	if err != nil {
		return nil, err
	}

	return previous, changes.write(path, data)
}

func (w claudeCodeWriter) Restore(target Target, previous map[string]string) error {
	path, err := w.configPath(target)
	if err != nil {
		return err
	}
	config, _, err := readJSON(path)
	if err != nil {
		return err
	}

	env := objectAt(config, "env")
	if env == nil {
		return nil
	}
	for _, key := range claudeCodeKeys {
		if value, ok := previous[key]; ok {
			env[key] = value
		} else {
			delete(env, key)
		}
	}
	for key := range (ClaudeModels{}).Env() {
		restoreClaudeModel(env, previous, key)
	}
	if len(env) == 0 {
		delete(config, "env")
	}

	data, err := encodeJSON(config)
	if err != nil {
		return err
	}

	changes := &txn{}
	if err := changes.write(path, data); err != nil {
		changes.abort()
		return err
	}
	return changes.commit()
}

// An older snapshot omits both entries. Leave that slot alone.
func restoreClaudeModel(env map[string]any, previous map[string]string, key string) {
	if value, ok := previous[key]; ok {
		env[key] = value
	} else if _, absent := previous[key+":absent"]; absent {
		delete(env, key)
	}
}

func (w claudeCodeWriter) Current(target Target) (string, error) {
	env, err := w.envOf(target)
	if err != nil || env == nil {
		return "", err
	}
	baseUrl, _ := env["ANTHROPIC_BASE_URL"].(string)
	return baseUrl, nil
}

func (w claudeCodeWriter) Builtin(target Target, previous map[string]string) string {
	if previous != nil {
		return emptyAs(previous["ANTHROPIC_MODEL"], claudeCodeBuiltin)
	}

	env, err := w.envOf(target)
	if err != nil || env == nil {
		return claudeCodeBuiltin
	}
	// A model beside an endpoint Gateway wrote is Gateway's, not the one Claude
	// Code would pick for itself.
	if baseUrl, _ := env["ANTHROPIC_BASE_URL"].(string); strings.Contains(baseUrl, "/v1/agents/") {
		return claudeCodeBuiltin
	}
	model, _ := env["ANTHROPIC_MODEL"].(string)
	return emptyAs(model, claudeCodeBuiltin)
}

// envOf is the env block of settings.json, nil when the file has none.
func (w claudeCodeWriter) envOf(target Target) (map[string]any, error) {
	path, err := w.configPath(target)
	if err != nil {
		return nil, err
	}
	config, _, err := readJSON(path)
	if err != nil {
		return nil, err
	}
	return objectAt(config, "env"), nil
}

// sessionEnv points Claude Code at the endpoint for one run. It is what a
// switch writes into settings.json, and beats it.
func (w claudeCodeWriter) sessionEnv(endpoint Endpoint) map[string]string {
	env := map[string]string{}
	for key, value := range w.env(endpoint, false) {
		if text, ok := value.(string); ok {
			env[key] = text
		}
	}
	return env
}

// env supplies the same authentication scheme for file writes and driven sessions.
func (claudeCodeWriter) env(endpoint Endpoint, masked bool) map[string]any {
	token := endpoint.ApiKey
	if masked {
		token = maskSecret(token)
	}

	env := map[string]any{
		"ANTHROPIC_BASE_URL": endpoint.BaseUrl,
	}
	// A provider that forwards the caller's own credentials has no token to
	// write, and writing one would override the sign-in Claude Code already
	// has, which is the login the switch is meant to keep using.
	if endpoint.ApiKey != "" {
		key := "ANTHROPIC_AUTH_TOKEN"
		if endpoint.AnthropicAuthHeader == "X-Api-Key" {
			key = "ANTHROPIC_API_KEY"
		}
		env[key] = token
	}
	if endpoint.Model != "" {
		env["ANTHROPIC_MODEL"] = endpoint.Model
	}
	if endpoint.ClaudeModels != nil {
		for key, value := range endpoint.ClaudeModels.Env() {
			if value != "" {
				env[key] = value
			}
		}
	}
	return env
}

func (claudeCodeWriter) configPath(target Target) (string, error) {
	home, err := agenthome.Resolve(target.Owner)
	if err != nil {
		return "", err
	}
	return filepath.Join(home, ".claude", "settings.json"), nil
}
