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

	"github.com/apache/casbin-gateway/agentprovider"
)

// GetAgentConfigBackups lists untouched original agent configuration files
// captured before Gateway modified them for the first time.
func (c *ApiController) GetAgentConfigBackups() {
	if c.RequireAdmin() {
		return
	}

	backups, err := agentprovider.ListOriginalBackups()
	if err != nil {
		c.ResponseError(err.Error())
		return
	}
	c.ResponseOk(backups)
}

// RestoreAgentConfigBackup puts one preserved original agent config file back.
func (c *ApiController) RestoreAgentConfigBackup() {
	if c.RequireAdmin() {
		return
	}

	var request struct {
		Id string `json:"id"`
	}
	if err := json.Unmarshal(c.Ctx.Input.RequestBody, &request); err != nil {
		c.ResponseError(err.Error())
		return
	}
	if _, err := agentprovider.RestoreOriginalBackup(request.Id); err != nil {
		c.ResponseError(err.Error())
		return
	}
	backups, err := agentprovider.ListOriginalBackups()
	if err != nil {
		c.ResponseError(err.Error())
		return
	}
	c.ResponseOk(backups)
}

// DeleteAgentConfigBackup drops one preserved original agent config backup.
func (c *ApiController) DeleteAgentConfigBackup() {
	if c.RequireAdmin() {
		return
	}

	var request struct {
		Id string `json:"id"`
	}
	if err := json.Unmarshal(c.Ctx.Input.RequestBody, &request); err != nil {
		c.ResponseError(err.Error())
		return
	}
	if err := agentprovider.DeleteOriginalBackup(request.Id); err != nil {
		c.ResponseError(err.Error())
		return
	}
	backups, err := agentprovider.ListOriginalBackups()
	if err != nil {
		c.ResponseError(err.Error())
		return
	}
	c.ResponseOk(backups)
}
