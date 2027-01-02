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

import * as React from "react";
import i18next from "i18next";

import * as AgentBackend from "@/backend/AgentBackend";
import type {TerminalOption} from "@/backend/AgentBackend";
import {Field} from "@/components/shared/form-dialog";
import {SimpleSelect} from "@/components/shared/simple-select";

export function TerminalField({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const [options, setOptions] = React.useState<TerminalOption[]>([]);

  React.useEffect(() => {
    let active = true;
    void AgentBackend.getTerminalOptions().then(response => {
      if (active && response.status === "ok" && Array.isArray(response.data)) {
        setOptions(response.data);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const selectOptions = React.useMemo(() => {
    const items = [
      {label: i18next.t("setting:Auto (system default)"), value: "auto"},
      ...options.map(option => ({
        label: option.installed
          ? option.label
          : `${option.label} (${i18next.t("setting:Not detected")})`,
        value: option.id,
      })),
    ];
    if (value && value !== "auto" && !items.some(item => item.value === value)) {
      items.push({label: value, value});
    }
    return items;
  }, [options, value]);

  return (
    <Field
      label={i18next.t("setting:Preferred terminal")}
      hint={i18next.t("setting:Preferred terminal hint")}
    >
      <SimpleSelect
        value={value || "auto"}
        onChange={next => onChange(next === "auto" ? "" : next)}
        options={selectOptions}
      />
    </Field>
  );
}
