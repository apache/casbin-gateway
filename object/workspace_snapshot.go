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
	"errors"
	"sort"
	"strings"

	"github.com/apache/casbin-gateway/util"
	"github.com/xorm-io/core"
)

// WorkspaceSnapshotRoute captures one agent's provider routing inside a snapshot.
type WorkspaceSnapshotRoute struct {
	AgentId   string   `json:"agentId"`
	Provider  string   `json:"provider"`
	Mode      string   `json:"mode"`
	Fallbacks []string `json:"fallbacks,omitempty"`
	Strategy  string   `json:"strategy,omitempty"`
}

// WorkspaceSnapshot stores a named set of multi-agent provider routings for a
// project or workflow so users can switch entire setups in one click.
type WorkspaceSnapshot struct {
	Owner       string                   `xorm:"varchar(100) notnull pk" json:"owner"`
	Name        string                   `xorm:"varchar(100) notnull pk" json:"name"`
	CreatedTime string                   `xorm:"varchar(100)" json:"createdTime"`
	UpdatedTime string                   `xorm:"varchar(100)" json:"updatedTime"`
	DisplayName string                   `xorm:"varchar(200)" json:"displayName"`
	ProjectDir  string                   `xorm:"varchar(500)" json:"projectDir"`
	Description string                   `xorm:"varchar(500)" json:"description"`
	Routes      []WorkspaceSnapshotRoute `xorm:"mediumtext" json:"routes"`
}

func GetWorkspaceSnapshots() ([]*WorkspaceSnapshot, error) {
	snapshots := []*WorkspaceSnapshot{}
	err := ormer.Engine.Where("owner = ?", AgentOwner).Desc("updated_time").Find(&snapshots)
	if err != nil {
		return nil, err
	}
	for _, snapshot := range snapshots {
		if snapshot.Routes == nil {
			snapshot.Routes = []WorkspaceSnapshotRoute{}
		}
	}
	return snapshots, nil
}

func GetWorkspaceSnapshot(name string) (*WorkspaceSnapshot, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return nil, nil
	}
	snapshot := WorkspaceSnapshot{Owner: AgentOwner, Name: name}
	existed, err := ormer.Engine.Get(&snapshot)
	if err != nil {
		return nil, err
	}
	if !existed {
		return nil, nil
	}
	if snapshot.Routes == nil {
		snapshot.Routes = []WorkspaceSnapshotRoute{}
	}
	return &snapshot, nil
}

func CaptureCurrentWorkspaceRoutes() ([]WorkspaceSnapshotRoute, error) {
	agents, err := GetAgents()
	if err != nil {
		return nil, err
	}
	routes := make([]WorkspaceSnapshotRoute, 0, len(agents))
	for _, item := range agents {
		if item.Provider == "" && len(item.Fallbacks) == 0 {
			continue
		}
		routes = append(routes, WorkspaceSnapshotRoute{
			AgentId:   item.Name,
			Provider:  item.Provider,
			Mode:      item.Mode,
			Fallbacks: append([]string{}, item.Fallbacks...),
			Strategy:  item.Strategy,
		})
	}
	sort.Slice(routes, func(left, right int) bool {
		return routes[left].AgentId < routes[right].AgentId
	})
	return routes, nil
}

func SaveWorkspaceSnapshot(snapshot *WorkspaceSnapshot) (*WorkspaceSnapshot, error) {
	if snapshot == nil {
		return nil, errors.New("snapshot is required")
	}
	snapshot.DisplayName = strings.TrimSpace(snapshot.DisplayName)
	snapshot.ProjectDir = strings.TrimSpace(snapshot.ProjectDir)
	snapshot.Description = strings.TrimSpace(snapshot.Description)
	snapshot.Name = strings.TrimSpace(snapshot.Name)
	if snapshot.DisplayName == "" && snapshot.Name == "" {
		return nil, errors.New("snapshot name is required")
	}
	if snapshot.DisplayName == "" {
		snapshot.DisplayName = snapshot.Name
	}
	if snapshot.Name == "" {
		snapshot.Name = snapshotSlug(snapshot.DisplayName)
	}
	if snapshot.Routes == nil {
		snapshot.Routes = []WorkspaceSnapshotRoute{}
	}

	now := util.GetCurrentTime()
	snapshot.Owner = AgentOwner
	snapshot.UpdatedTime = now

	existing, err := GetWorkspaceSnapshot(snapshot.Name)
	if err != nil {
		return nil, err
	}
	if existing == nil {
		snapshot.CreatedTime = now
		if _, err := ormer.Engine.Insert(snapshot); err != nil {
			return nil, err
		}
		return snapshot, nil
	}
	snapshot.CreatedTime = existing.CreatedTime
	if _, err := ormer.Engine.ID(core.PK{AgentOwner, snapshot.Name}).AllCols().Update(snapshot); err != nil {
		return nil, err
	}
	return snapshot, nil
}

func DeleteWorkspaceSnapshot(name string) error {
	name = strings.TrimSpace(name)
	if name == "" {
		return errors.New("snapshot name is required")
	}
	_, err := ormer.Engine.ID(core.PK{AgentOwner, name}).Delete(&WorkspaceSnapshot{})
	return err
}

func snapshotSlug(displayName string) string {
	var b strings.Builder
	lastDash := false
	for _, r := range strings.ToLower(displayName) {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
			lastDash = false
		} else if !lastDash && b.Len() > 0 {
			b.WriteByte('-')
			lastDash = true
		}
	}
	slug := strings.Trim(b.String(), "-")
	if slug == "" {
		return "snapshot-" + util.GenerateToken(6)
	}
	if len(slug) > 64 {
		slug = slug[:64]
	}
	return slug
}
