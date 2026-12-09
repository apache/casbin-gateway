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

import {checkProviderConnectivity} from "@/backend/ProviderBackend";
import {Button} from "@/components/ui/button";

export function ProviderConnectivityCheck({id, disabled}: {id: string; disabled: boolean}) {
  const [checking, setChecking] = React.useState(false);
  const [result, setResult] = React.useState<Awaited<ReturnType<typeof checkProviderConnectivity>>["data"] | null>(null);
  const [error, setError] = React.useState("");
  const run = async () => {
    setChecking(true);
    setResult(null);
    setError("");
    try {
      const response = await checkProviderConnectivity(id);
      if (response.status === "ok") {
        setResult(response.data);
      } else {
        setError(response.msg || i18next.t("provider:Address check failed"));
      }
    } catch (failure) {
      setError(String(failure));
    } finally {
      setChecking(false);
    }
  };
  return (
    <div className="w-full space-y-1">
      <Button type="button" variant="outline" size="sm" disabled={disabled} loading={checking} onClick={() => void run()}>
        {i18next.t("provider:Check address")}
      </Button>
      <p className="text-muted-foreground text-xs">{i18next.t("provider:Address check hint")}</p>
      <div role="status" className="break-words text-xs">
        {error || (result ? result.reachable
          ? `${i18next.t("provider:Address reachable")} · HTTP ${result.statusCode} · ${result.latencyMs} ms`
          : `${i18next.t("provider:Address unreachable")}: ${result.message || ""}` : "")}
      </div>
    </div>
  );
}
