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

	"github.com/apache/casbin-gateway/agent"
	"github.com/apache/casbin-gateway/agentprovider"
)

// GetCommonConfigs lists shared per-agent configuration snippets.
func (c *ApiController) GetCommonConfigs() {
	if c.RequireAdmin() {
		return
	}

	items, err := agentprovider.ListCommonConfigs()
	if err != nil {
		c.ResponseError(err.Error())
		return
	}
	c.ResponseOk(items)
}

// SaveCommonConfig validates and stores one agent's shared configuration snippet,
// optionally applying it to every discovered installation of that agent now.
func (c *ApiController) SaveCommonConfig() {
	if c.RequireAdmin() {
		return
	}

	var request struct {
		AgentId  string `json:"agentId"`
		Content  string `json:"content"`
		Enabled  bool   `json:"enabled"`
		ApplyNow bool   `json:"applyNow"`
	}
	if err := json.Unmarshal(c.Ctx.Input.RequestBody, &request); err != nil {
		c.ResponseError(err.Error())
		return
	}

	saved, err := agentprovider.SaveCommonConfig(request.AgentId, request.Content, request.Enabled)
	if err != nil {
		c.ResponseError(err.Error())
		return
	}

	applied := 0
	if request.ApplyNow && saved.Enabled {
		installations, err := agent.Scan(false)
		if err != nil {
			c.ResponseError(err.Error())
			return
		}
		for _, installation := range installations {
			if installation.AgentId != saved.AgentId {
				continue
			}
			target := agentprovider.Target{
				AgentId: installation.AgentId,
				Path:    installation.Path,
				Owner:   installation.Owner,
			}
			if err := agentprovider.ApplyCommonConfig(target); err != nil {
				c.ResponseError(err.Error())
				return
			}
			applied++
		}
	}

	c.ResponseOk(saved, applied)
}
