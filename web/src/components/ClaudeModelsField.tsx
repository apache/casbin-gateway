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

import {useId, useState} from "react";
import i18next from "i18next";

import {Field} from "@/components/shared/form-dialog";
import {Input} from "@/components/ui/input";
import {cn} from "@/lib/utils";
import type {ClaudeModels, Provider} from "@/types";

const slots = [
  {key: "opus", label: "Opus"},
  {key: "sonnet", label: "Sonnet"},
  {key: "haiku", label: "Haiku"},
  {key: "smallFast", label: "Small Fast"},
] as const;

export function ClaudeModelsField({provider, className, onChange}: {
  provider: Provider;
  className?: string;
  onChange: (models: ClaudeModels) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(() => slots.some(({key}) => Boolean(provider.claudeModels?.[key])));
  return (
    <details className={cn("rounded-md border px-3 py-2", className)} open={open} onToggle={event => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer text-sm font-medium">{i18next.t("provider:Claude Code model bindings")}</summary>
      <p className="text-muted-foreground mt-2 text-xs">{i18next.t("provider:Claude Code model bindings hint")}</p>
      <datalist id={id}>
        {[...new Set(provider.models ?? [])].map(model => <option key={model} value={model} />)}
      </datalist>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {slots.map(({key, label}) => (
          <Field key={key} label={label} htmlFor={`${id}-${key}`}>
            <Input
              id={`${id}-${key}`}
              list={id}
              value={provider.claudeModels?.[key] ?? ""}
              placeholder={i18next.t("provider:Use Claude Code settings")}
              onChange={event => onChange({...provider.claudeModels, [key]: event.target.value})}
            />
          </Field>
        ))}
      </div>
    </details>
  );
}
