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

//go:build windows

package agentprocess

import (
	"fmt"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"syscall"

	"github.com/apache/casbin-gateway/conf"
)

func terminalOptions() []TerminalOption {
	check := func(bin string) bool {
		_, err := exec.LookPath(bin)
		return err == nil
	}
	return []TerminalOption{
		{Id: "wt", Label: "Windows Terminal", Installed: check("wt.exe")},
		{Id: "pwsh", Label: "PowerShell 7", Installed: check("pwsh.exe")},
		{Id: "powershell", Label: "Windows PowerShell", Installed: check("powershell.exe")},
		{Id: "cmd", Label: "Command Prompt", Installed: true},
	}
}

// start hands the launch to the preferred Windows terminal (or cmd /c start by
// default), detaching the app from Gateway and giving a CLI a console window.
func start(target Target) error {
	command := `"` + target.Executable + `"`
	if len(target.Args) > 0 {
		command += " " + strings.Join(target.Args, " ")
	}
	line := `cmd.exe /c start "" ` + command
	if !target.Desktop {
		preferred := strings.ToLower(strings.TrimSpace(conf.GetPreferredTerminal()))
		switch preferred {
		case "wt":
			if _, err := exec.LookPath("wt.exe"); err != nil {
				return fmt.Errorf("preferred terminal %q is not installed", "Windows Terminal")
			}
			line = `wt.exe new-tab cmd.exe /k ` + command
		case "pwsh":
			if _, err := exec.LookPath("pwsh.exe"); err != nil {
				return fmt.Errorf("preferred terminal %q is not installed", "PowerShell 7")
			}
			line = `cmd.exe /c start "" pwsh.exe -NoExit -Command "& ` + psQuote(target.Executable) + psArgs(target.Args) + `"`
		case "powershell":
			if _, err := exec.LookPath("powershell.exe"); err != nil {
				return fmt.Errorf("preferred terminal %q is not installed", "Windows PowerShell")
			}
			line = `cmd.exe /c start "" powershell.exe -NoExit -Command "& ` + psQuote(target.Executable) + psArgs(target.Args) + `"`
		default:
			line = `cmd.exe /c start "" cmd.exe /k ` + command
		}
	}

	cmd := exec.Command("cmd.exe")
	cmd.SysProcAttr = &syscall.SysProcAttr{CmdLine: line}
	if home, err := os.UserHomeDir(); err == nil {
		cmd.Dir = home
	}
	return cmd.Run()
}

func psQuote(value string) string {
	return "'" + strings.ReplaceAll(value, "'", "''") + "'"
}

func psArgs(args []string) string {
	if len(args) == 0 {
		return ""
	}
	quoted := make([]string, len(args))
	for index, arg := range args {
		quoted[index] = psQuote(arg)
	}
	return " " + strings.Join(quoted, " ")
}

// stop takes the whole tree: a CLI runs under the console window that started
// it, and killing the window alone leaves the agent behind.
func stop(pid int) error {
	cmd := exec.Command("taskkill", "/F", "/T", "/PID", strconv.Itoa(pid))
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return cmd.Run()
}
