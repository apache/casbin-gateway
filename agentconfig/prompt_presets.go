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
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"unicode"
	"unicode/utf8"
)

const maxPromptPresetName = 80

var (
	promptPresetsLock     sync.Mutex
	errPromptPresetExists = errors.New("a prompt preset already has this name")
)

type PromptPreset struct {
	Name    string `json:"name"`
	Content string `json:"content"`
}

// PromptPresets is a library shared by the instruction editors in one OS home.
func PromptPresets(owner string) ([]PromptPreset, error) {
	path, err := promptPresetsPath(owner)
	if err != nil {
		return nil, err
	}
	return readPromptPresets(path)
}

// CreatePromptPreset saves a draft without writing any agent instruction file.
func CreatePromptPreset(owner string, preset PromptPreset) ([]PromptPreset, error) {
	if err := normalizePromptPreset(&preset); err != nil {
		return nil, err
	}
	return changePromptPresets(owner, func(presets []PromptPreset) ([]PromptPreset, error) {
		if findPromptPreset(presets, preset.Name) >= 0 {
			return nil, errPromptPresetExists
		}
		return insertPromptPreset(presets, preset), nil
	})
}

// ImportPromptPreset keeps existing presets and returns the name used and
// whether the import created a new entry.
func ImportPromptPreset(owner string, preset PromptPreset) (string, bool, error) {
	if err := normalizePromptPreset(&preset); err != nil {
		return "", false, err
	}
	base := []rune(preset.Name)
	_, err := changePromptPresets(owner, func(presets []PromptPreset) ([]PromptPreset, error) {
		for copyNumber := 2; ; copyNumber++ {
			index := findPromptPreset(presets, preset.Name)
			if index < 0 {
				return insertPromptPreset(presets, preset), nil
			}
			if presets[index].Content == preset.Content {
				preset.Name = presets[index].Name
				return nil, errPromptPresetExists
			}
			suffix := fmt.Sprintf(" (%d)", copyNumber)
			preset.Name = string(base[:min(len(base), maxPromptPresetName-len(suffix))]) + suffix
		}
	})
	if errors.Is(err, errPromptPresetExists) {
		return preset.Name, false, nil
	}
	return preset.Name, err == nil, err
}

func normalizePromptPreset(preset *PromptPreset) error {
	preset.Name = strings.TrimSpace(preset.Name)
	if preset.Name == "" || utf8.RuneCountInString(preset.Name) > maxPromptPresetName ||
		strings.ContainsFunc(preset.Name, unicode.IsControl) {
		return fmt.Errorf("enter a preset name of 1 to %d characters without control characters", maxPromptPresetName)
	}
	if len(preset.Content) > maxPromptBytes {
		return fmt.Errorf("these instructions are larger than the %d bytes Gateway edits", maxPromptBytes)
	}
	return nil
}

func findPromptPreset(presets []PromptPreset, name string) int {
	return slices.IndexFunc(presets, func(existing PromptPreset) bool {
		return strings.EqualFold(existing.Name, name)
	})
}

func insertPromptPreset(presets []PromptPreset, preset PromptPreset) []PromptPreset {
	presets = append(presets, preset)
	slices.SortFunc(presets, func(a, b PromptPreset) int {
		return strings.Compare(a.Name, b.Name)
	})
	return presets
}

func DeletePromptPreset(owner string, name string) ([]PromptPreset, error) {
	return changePromptPresets(owner, func(presets []PromptPreset) ([]PromptPreset, error) {
		return slices.DeleteFunc(presets, func(preset PromptPreset) bool {
			return preset.Name == name
		}), nil
	})
}

func promptPresetsPath(owner string) (string, error) {
	home, err := homeOf(owner)
	if err != nil {
		return "", err
	}
	return filepath.Join(home, trashRoot, "prompt-presets.json"), nil
}

func readPromptPresets(path string) ([]PromptPreset, error) {
	presets := []PromptPreset{}
	raw, err := os.ReadFile(path)
	if os.IsNotExist(err) {
		return presets, nil
	}
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(raw, &presets); err != nil {
		return nil, fmt.Errorf("read prompt presets: %w", err)
	}
	if presets == nil {
		return nil, errors.New("prompt presets must be a JSON array")
	}
	return presets, nil
}

func changePromptPresets(owner string, change func([]PromptPreset) ([]PromptPreset, error)) ([]PromptPreset, error) {
	promptPresetsLock.Lock()
	defer promptPresetsLock.Unlock()

	path, err := promptPresetsPath(owner)
	if err != nil {
		return nil, err
	}
	presets, err := readPromptPresets(path)
	if err != nil {
		return nil, err
	}
	presets, err = change(presets)
	if err != nil {
		return nil, err
	}
	raw, err := json.Marshal(presets)
	if err != nil {
		return nil, err
	}
	if err := writeFile(path, raw, defaultConfigMode); err != nil {
		return nil, err
	}
	return presets, nil
}
