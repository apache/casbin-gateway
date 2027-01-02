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

//go:build darwin

package agentprocess

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/apache/casbin-gateway/conf"
)

func darwinAppInstalled(appName string) bool {
	if _, err := os.Stat(filepath.Join("/Applications", appName)); err == nil {
		return true
	}
	if home, err := os.UserHomeDir(); err == nil {
		if _, err := os.Stat(filepath.Join(home, "Applications", appName)); err == nil {
			return true
		}
	}
	return false
}

func terminalOptions() []TerminalOption {
	return []TerminalOption{
		{Id: "terminal", Label: "Terminal", Installed: true},
		{Id: "iterm2", Label: "iTerm2", Installed: darwinAppInstalled("iTerm.app")},
		{Id: "ghostty", Label: "Ghostty", Installed: darwinAppInstalled("Ghostty.app")},
		{Id: "warp", Label: "Warp", Installed: darwinAppInstalled("Warp.app")},
	}
}

func start(target Target) error {
	if target.Desktop {
		if bundle := appBundle(target.Executable); bundle != "" {
			arguments := []string{"-a", bundle}
			if len(target.Args) > 0 {
				arguments = append(append(arguments, "--args"), target.Args...)
			}
			return spawn("open", arguments...)
		}
		return spawn(target.Executable, target.Args...)
	}

	command := shellQuote(target.Executable)
	for _, argument := range target.Args {
		command += " " + shellQuote(argument)
	}

	preferred := strings.ToLower(strings.TrimSpace(conf.GetPreferredTerminal()))
	switch preferred {
	case "iterm2":
		if !darwinAppInstalled("iTerm.app") {
			return fmt.Errorf("preferred terminal %q is not installed", "iTerm2")
		}
		return spawn("osascript",
			"-e", `tell application "iTerm" to create window with default profile command `+appleScriptString(command),
			"-e", `tell application "iTerm" to activate`)
	case "ghostty":
		if !darwinAppInstalled("Ghostty.app") {
			return fmt.Errorf("preferred terminal %q is not installed", "Ghostty")
		}
		arguments := append([]string{"-na", "Ghostty", "--args", "-e", target.Executable}, target.Args...)
		return spawn("open", arguments...)
	case "warp":
		if !darwinAppInstalled("Warp.app") {
			return fmt.Errorf("preferred terminal %q is not installed", "Warp")
		}
		if len(target.Args) == 0 {
			return spawn("open", "-a", "Warp", target.Executable)
		}
		return spawn("osascript",
			"-e", `tell application "Warp" to activate`,
			"-e", `tell application "System Events" to keystroke `+appleScriptString(command+"\n"))
	}

	if len(target.Args) == 0 {
		return spawn("open", "-a", "Terminal", target.Executable)
	}

	// open hands Terminal a file to run and has nowhere to put arguments, so a
	// command line is scripted instead. Only an agent that needs arguments pays
	// for it: scripting Terminal asks the user for automation access, opening it
	// does not.
	return spawn("osascript",
		"-e", `tell application "Terminal" to do script `+appleScriptString(command),
		"-e", `tell application "Terminal" to activate`)
}

func shellQuote(value string) string {
	return "'" + strings.ReplaceAll(value, "'", `'\''`) + "'"
}

func appleScriptString(value string) string {
	value = strings.ReplaceAll(value, `\`, `\\`)
	return `"` + strings.ReplaceAll(value, `"`, `\"`) + `"`
}

// appBundle is the .app an executable lives in, empty outside a bundle. Opening
// the bundle rather than the binary inside it is what registers the app with the
// window server.
func appBundle(executable string) string {
	for dir := filepath.Dir(executable); ; {
		if strings.HasSuffix(dir, ".app") {
			return dir
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			return ""
		}
		dir = parent
	}
}
