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
	"errors"
	"os"
	"path/filepath"
	"strings"

	"github.com/apache/casbin-gateway/agent"
	"github.com/apache/casbin-gateway/agenthistory"
	"github.com/apache/casbin-gateway/agenthome"
	"github.com/apache/casbin-gateway/agentprocess"
	"github.com/apache/casbin-gateway/object"
	"github.com/google/uuid"
)

// ResumeAgentSession opens a console window on the host in the session's
// project directory and resumes the session there with the agent's own CLI.
// Only the agent and the transcript key are taken from the request: the ID,
// the directory and the program all come from what a scan found.
func (c *ApiController) ResumeAgentSession() {
	if c.RequireAdmin() {
		return
	}

	var requested struct {
		Agent   string `json:"agent"`
		Session string `json:"session"`
	}
	if err := json.Unmarshal(c.Ctx.Input.RequestBody, &requested); err != nil {
		c.ResponseError(err.Error())
		return
	}
	agentId, sessionKey := requested.Agent, requested.Session
	if agentId == "" || sessionKey == "" {
		c.ResponseError("agent and session are required")
		return
	}

	var session *agenthistory.Session
	for _, candidate := range object.HistoricalSessions(agentId) {
		if candidate.SessionKey == sessionKey {
			session = &candidate
			break
		}
	}
	if session == nil {
		c.ResponseError("no transcript on disk for this session")
		return
	}

	target, err := resumeTarget(*session)
	if err != nil {
		c.ResponseError(err.Error())
		return
	}
	if err := agentprocess.Start(target); err != nil {
		c.ResponseError(err.Error())
		return
	}
	c.ResponseOk(target.Dir)
}

func resumeArgs(agentId string, resumeId string) ([]string, error) {
	if _, err := uuid.Parse(resumeId); err != nil {
		return nil, errors.New("this session has no ID its CLI can resume")
	}
	switch agentId {
	case "claude-code":
		return []string{"--resume", resumeId}, nil
	case "codex-cli":
		return []string{"resume", resumeId}, nil
	default:
		return nil, errors.New("this agent cannot resume a session from the command line")
	}
}

func resumeTarget(session agenthistory.Session) (agentprocess.Target, error) {
	args, err := resumeArgs(session.Agent, session.ResumeId)
	if err != nil {
		return agentprocess.Target{}, err
	}

	dir := session.Cwd
	if dir != "" {
		if info, err := os.Stat(dir); err != nil || !info.IsDir() {
			return agentprocess.Target{}, errors.New("the project directory of this session no longer exists: " + dir)
		}
	}

	installation, err := resumeInstallation(session)
	if err != nil {
		return agentprocess.Target{}, err
	}
	target := processTarget(installation)
	target.Args = append(append([]string{}, target.Args...), args...)
	target.Dir = dir
	return target, nil
}

// resumeInstallation picks the CLI of the account whose home holds the
// transcript, since that account's state is what knows the session.
func resumeInstallation(session agenthistory.Session) (agent.Installation, error) {
	installations, err := agent.Scan(false)
	if err != nil {
		return agent.Installation{}, err
	}

	var fallback *agent.Installation
	for index := range installations {
		installation := installations[index]
		if installation.AgentId != session.Agent {
			continue
		}
		launch := agent.LaunchOf(installation)
		if launch.Executable == "" || launch.Desktop {
			continue
		}
		home, err := agenthome.Resolve(installation.Owner)
		if err == nil && isWithin(home, session.Path) {
			return installation, nil
		}
		if fallback == nil {
			fallback = &installations[index]
		}
	}
	if fallback != nil {
		return *fallback, nil
	}
	return agent.Installation{}, errors.New("no installed CLI of this agent was found to resume the session with")
}

func isWithin(dir string, path string) bool {
	relative, err := filepath.Rel(dir, path)
	return err == nil && relative != ".." && !strings.HasPrefix(relative, ".."+string(filepath.Separator)) && !filepath.IsAbs(relative)
}
