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

//go:build linux

package agentprocess

import (
	"errors"
	"fmt"
	"os/exec"
	"strings"

	"github.com/apache/casbin-gateway/conf"
)

type linuxTerminal struct {
	id    string
	label string
	bin   string
	args  []string
}

// terminals are tried in order, each with the flags that end its own options.
var terminals = []linuxTerminal{
	{id: "x-terminal-emulator", label: "System default (x-terminal-emulator)", bin: "x-terminal-emulator", args: []string{"-e"}},
	{id: "gnome-terminal", label: "GNOME Terminal", bin: "gnome-terminal", args: []string{"--"}},
	{id: "konsole", label: "Konsole", bin: "konsole", args: []string{"-e"}},
	{id: "kitty", label: "Kitty", bin: "kitty", args: []string{"--"}},
	{id: "alacritty", label: "Alacritty", bin: "alacritty", args: []string{"-e"}},
	{id: "wezterm", label: "WezTerm", bin: "wezterm", args: []string{"start", "--"}},
	{id: "xfce4-terminal", label: "XFCE Terminal", bin: "xfce4-terminal", args: []string{"-e"}},
	{id: "xterm", label: "xterm", bin: "xterm", args: []string{"-e"}},
}

func terminalOptions() []TerminalOption {
	options := make([]TerminalOption, 0, len(terminals))
	for _, terminal := range terminals {
		_, err := exec.LookPath(terminal.bin)
		options = append(options, TerminalOption{
			Id:        terminal.id,
			Label:     terminal.label,
			Installed: err == nil,
		})
	}
	return options
}

func start(target Target) error {
	if target.Desktop {
		return spawn(target.Executable, target.Args...)
	}

	preferred := strings.ToLower(strings.TrimSpace(conf.GetPreferredTerminal()))
	if preferred != "" && preferred != "auto" {
		for _, terminal := range terminals {
			if terminal.id == preferred {
				path, err := exec.LookPath(terminal.bin)
				if err != nil {
					return fmt.Errorf("preferred terminal %q is not installed", terminal.label)
				}
				arguments := append(append([]string{}, terminal.args...), target.Executable)
				return spawn(path, append(arguments, target.Args...)...)
			}
		}
	}

	for _, terminal := range terminals {
		path, err := exec.LookPath(terminal.bin)
		if err != nil {
			continue
		}
		arguments := append(append([]string{}, terminal.args...), target.Executable)
		return spawn(path, append(arguments, target.Args...)...)
	}
	return errors.New("no terminal emulator was found to run this agent in")
}
