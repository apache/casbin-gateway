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
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/apache/casbin-gateway/conf"
)

// OriginalBackup describes one untouched native agent configuration file
// preserved before Gateway ever modified it.
type OriginalBackup struct {
	Id         string `json:"id"`
	Path       string `json:"path"`
	FileName   string `json:"fileName"`
	Size       int64  `json:"size"`
	CapturedAt string `json:"capturedAt"`
	Exists     bool   `json:"exists"`
	Differs    bool   `json:"differs"`
}

type originalBackupMeta struct {
	Id         string      `json:"id"`
	Path       string      `json:"path"`
	Mode       os.FileMode `json:"mode"`
	Sha256     string      `json:"sha256"`
	Size       int64       `json:"size"`
	CapturedAt string      `json:"capturedAt"`
}

func originalBackupDir() string {
	return filepath.Join(conf.GetAgentPatchStateDir(), "original-backups")
}

func originalBackupId(path string) string {
	sum := sha256.Sum256([]byte(filepath.Clean(path)))
	return hex.EncodeToString(sum[:])[:16]
}

func isValidBackupId(id string) bool {
	if len(id) != 16 {
		return false
	}
	for _, r := range id {
		if !((r >= '0' && r <= '9') || (r >= 'a' && r <= 'f')) {
			return false
		}
	}
	return true
}

func isUnderDir(parent string, child string) bool {
	rel, err := filepath.Rel(filepath.Clean(parent), filepath.Clean(child))
	return err == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)) && !filepath.IsAbs(rel)
}

// preserveOriginal saves a copy of an external agent config file the first time
// Gateway writes to it. Subsequent writes leave the original copy untouched.
func preserveOriginal(path string, content []byte, mode os.FileMode) error {
	clean := filepath.Clean(path)
	if isUnderDir(conf.GetAgentPatchStateDir(), clean) {
		return nil
	}

	dir := originalBackupDir()
	id := originalBackupId(clean)
	metaPath := filepath.Join(dir, id+".meta.json")
	if _, err := os.Stat(metaPath); err == nil {
		return nil
	}

	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	if mode == 0 {
		mode = defaultMode
	}

	dataPath := filepath.Join(dir, id+".bak")
	if err := os.WriteFile(dataPath, content, 0o600); err != nil {
		return err
	}

	sum := sha256.Sum256(content)
	meta := originalBackupMeta{
		Id:         id,
		Path:       clean,
		Mode:       mode,
		Sha256:     hex.EncodeToString(sum[:]),
		Size:       int64(len(content)),
		CapturedAt: time.Now().UTC().Format(time.RFC3339),
	}
	encoded, err := json.MarshalIndent(meta, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(metaPath, append(encoded, '\n'), 0o600)
}

// ListOriginalBackups returns all preserved pre-Gateway native config files.
func ListOriginalBackups() ([]OriginalBackup, error) {
	dir := originalBackupDir()
	entries, err := os.ReadDir(dir)
	if os.IsNotExist(err) {
		return []OriginalBackup{}, nil
	}
	if err != nil {
		return nil, err
	}

	result := make([]OriginalBackup, 0, len(entries)/2)
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".meta.json") {
			continue
		}
		raw, err := os.ReadFile(filepath.Join(dir, entry.Name()))
		if err != nil {
			continue
		}
		var meta originalBackupMeta
		if err := json.Unmarshal(raw, &meta); err != nil || meta.Id == "" || meta.Path == "" {
			continue
		}
		result = append(result, originalBackupView(meta))
	}

	sort.Slice(result, func(left, right int) bool {
		if result[left].CapturedAt != result[right].CapturedAt {
			return result[left].CapturedAt > result[right].CapturedAt
		}
		return result[left].Path < result[right].Path
	})
	return result, nil
}

// RestoreOriginalBackup writes the preserved original bytes back to disk.
func RestoreOriginalBackup(id string) (*OriginalBackup, error) {
	if !isValidBackupId(id) {
		return nil, errors.New("invalid backup ID")
	}

	dir := originalBackupDir()
	rawMeta, err := os.ReadFile(filepath.Join(dir, id+".meta.json"))
	if os.IsNotExist(err) {
		return nil, errors.New("backup not found")
	}
	if err != nil {
		return nil, err
	}
	var meta originalBackupMeta
	if err := json.Unmarshal(rawMeta, &meta); err != nil {
		return nil, err
	}

	content, err := os.ReadFile(filepath.Join(dir, id+".bak"))
	if err != nil {
		return nil, err
	}

	changes := &txn{}
	defer changes.abort()
	if err := changes.write(meta.Path, content); err != nil {
		return nil, err
	}
	if meta.Mode != 0 && len(changes.files) == 1 {
		_ = os.Chmod(changes.files[0].temp, meta.Mode)
	}
	if err := changes.commit(); err != nil {
		return nil, err
	}

	view := originalBackupView(meta)
	return &view, nil
}

// DeleteOriginalBackup removes one preserved original backup entry.
func DeleteOriginalBackup(id string) error {
	if !isValidBackupId(id) {
		return errors.New("invalid backup ID")
	}
	dir := originalBackupDir()
	if err := removeFile(filepath.Join(dir, id+".meta.json")); err != nil {
		return err
	}
	return removeFile(filepath.Join(dir, id+".bak"))
}

func originalBackupView(meta originalBackupMeta) OriginalBackup {
	view := OriginalBackup{
		Id:         meta.Id,
		Path:       meta.Path,
		FileName:   filepath.Base(meta.Path),
		Size:       meta.Size,
		CapturedAt: meta.CapturedAt,
	}
	current, err := os.ReadFile(meta.Path)
	if err == nil {
		view.Exists = true
		sum := sha256.Sum256(current)
		view.Differs = hex.EncodeToString(sum[:]) != meta.Sha256
	}
	return view
}
