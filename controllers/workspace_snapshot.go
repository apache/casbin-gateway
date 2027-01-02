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

package controllers

import (
	"encoding/json"
	"fmt"

	"github.com/apache/casbin-gateway/agent"
	"github.com/apache/casbin-gateway/object"
)

// GetWorkspaceSnapshots lists saved project workspace snapshots.
func (c *ApiController) GetWorkspaceSnapshots() {
	if c.RequireAdmin() {
		return
	}

	snapshots, err := object.GetWorkspaceSnapshots()
	if err != nil {
		c.ResponseError(err.Error())
		return
	}
	c.ResponseOk(snapshots)
}

// SaveWorkspaceSnapshot captures the current multi-agent provider routings
// into a named project workspace snapshot.
func (c *ApiController) SaveWorkspaceSnapshot() {
	if c.RequireAdmin() {
		return
	}

	var request struct {
		Name        string `json:"name"`
		DisplayName string `json:"displayName"`
		ProjectDir  string `json:"projectDir"`
		Description string `json:"description"`
	}
	if err := json.Unmarshal(c.Ctx.Input.RequestBody, &request); err != nil {
		c.ResponseError(err.Error())
		return
	}

	routes, err := object.CaptureCurrentWorkspaceRoutes()
	if err != nil {
		c.ResponseError(err.Error())
		return
	}

	_, err = object.SaveWorkspaceSnapshot(&object.WorkspaceSnapshot{
		Name:        request.Name,
		DisplayName: request.DisplayName,
		ProjectDir:  request.ProjectDir,
		Description: request.Description,
		Routes:      routes,
	})
	if err != nil {
		c.ResponseError(err.Error())
		return
	}

	snapshots, err := object.GetWorkspaceSnapshots()
	if err != nil {
		c.ResponseError(err.Error())
		return
	}
	c.ResponseOk(snapshots)
}

// ApplyWorkspaceSnapshot applies all agent provider routings saved in one snapshot.
func (c *ApiController) ApplyWorkspaceSnapshot() {
	if c.RequireAdmin() {
		return
	}

	var request struct {
		Name string `json:"name"`
	}
	if err := json.Unmarshal(c.Ctx.Input.RequestBody, &request); err != nil {
		c.ResponseError(err.Error())
		return
	}

	snapshot, err := object.GetWorkspaceSnapshot(request.Name)
	if err != nil {
		c.ResponseError(err.Error())
		return
	}
	if snapshot == nil {
		c.ResponseError("workspace snapshot not found")
		return
	}

	type applyResult struct {
		Applied int      `json:"applied"`
		Errors  []string `json:"errors,omitempty"`
	}
	result := applyResult{}
	for _, route := range snapshot.Routes {
		if !agent.IsKnownAgentId(route.AgentId) {
			result.Errors = append(result.Errors, fmt.Sprintf("%s: unknown agent", route.AgentId))
			continue
		}
		if _, err := saveAgentRouting(route.AgentId, route.Provider, route.Fallbacks, route.Mode, route.Strategy); err != nil {
			result.Errors = append(result.Errors, fmt.Sprintf("%s: %v", route.AgentId, err))
			continue
		}
		result.Applied++
	}
	c.ResponseOk(result)
}

// DeleteWorkspaceSnapshot removes one saved workspace snapshot.
func (c *ApiController) DeleteWorkspaceSnapshot() {
	if c.RequireAdmin() {
		return
	}

	var request struct {
		Name string `json:"name"`
	}
	if err := json.Unmarshal(c.Ctx.Input.RequestBody, &request); err != nil {
		c.ResponseError(err.Error())
		return
	}
	if err := object.DeleteWorkspaceSnapshot(request.Name); err != nil {
		c.ResponseError(err.Error())
		return
	}

	snapshots, err := object.GetWorkspaceSnapshots()
	if err != nil {
		c.ResponseError(err.Error())
		return
	}
	c.ResponseOk(snapshots)
}
