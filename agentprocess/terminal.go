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

package agentprocess

// TerminalOption describes one terminal emulator supported on this host OS.
type TerminalOption struct {
	Id        string `json:"id"`
	Label     string `json:"label"`
	Installed bool   `json:"installed"`
}

// TerminalOptions lists the terminal emulators supported on this OS and whether
// each is installed on the host.
func TerminalOptions() []TerminalOption {
	return terminalOptions()
}
