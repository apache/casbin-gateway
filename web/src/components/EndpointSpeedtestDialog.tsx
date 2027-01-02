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
import {Check, Gauge, Zap} from "lucide-react";
import i18next from "i18next";

import * as ProviderBackend from "@/backend/ProviderBackend";
import type {EndpointSpeedResult} from "@/backend/ProviderBackend";
import * as Setting from "@/Setting";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger} from "@/components/ui/dialog";
import {Textarea} from "@/components/ui/textarea";

function latencyVariant(result: EndpointSpeedResult) {
  if (!result.reachable) {
    return "destructive" as const;
  }
  if (result.latencyMs < 300) {
    return "success" as const;
  }
  if (result.latencyMs < 1000) {
    return "warning" as const;
  }
  return "destructive" as const;
}

export function EndpointSpeedtestDialog({
  currentUrl,
  presetUrls,
  onSelect,
}: {
  currentUrl: string;
  presetUrls?: string[];
  onSelect: (url: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [input, setInput] = React.useState("");
  const [testing, setTesting] = React.useState(false);
  const [results, setResults] = React.useState<EndpointSpeedResult[]>([]);

  React.useEffect(() => {
    if (!open) {
      return;
    }
    const seed = Array.from(new Set([currentUrl, ...(presetUrls ?? [])].map(item => item.trim()).filter(Boolean)));
    setInput(seed.join("\n"));
    setResults([]);
  }, [open, currentUrl, presetUrls]);

  const parsedUrls = React.useMemo(
    () => Array.from(new Set(input.split(/\r?\n/).map(line => line.trim()).filter(Boolean))),
    [input],
  );

  const sortedResults = React.useMemo(() => {
    return [...results].sort((left, right) => {
      if (left.reachable !== right.reachable) {
        return left.reachable ? -1 : 1;
      }
      return left.latencyMs - right.latencyMs;
    });
  }, [results]);

  const fastest = sortedResults.find(item => item.reachable);

  const runTest = async() => {
    if (parsedUrls.length === 0) {
      return;
    }
    setTesting(true);
    try {
      const response = await ProviderBackend.speedtestEndpoints(parsedUrls);
      if (response.status === "ok") {
        setResults(response.data ?? []);
      } else {
        Setting.showMessage("error", `${i18next.t("provider:Endpoint speedtest failed")}: ${response.msg}`);
      }
    } catch (failure) {
      Setting.showMessage("error", `${i18next.t("provider:Endpoint speedtest failed")}: ${String(failure)}`);
    } finally {
      setTesting(false);
    }
  };

  const apply = (url: string) => {
    onSelect(url);
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="shrink-0">
          <Gauge className="size-4" />
          {i18next.t("provider:Speedtest")}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Gauge className="size-4" />
            {i18next.t("provider:Endpoint speedtest")}
          </DialogTitle>
          <DialogDescription>
            {i18next.t("provider:Endpoint speedtest hint")}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <Textarea
            rows={5}
            value={input}
            onChange={event => setInput(event.target.value)}
            placeholder={"https://api.example.com/v1\nhttps://mirror.example.com/v1"}
            className="font-mono text-xs"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-muted-foreground text-xs">
              {i18next.t("provider:{count} endpoints").replace("{count}", String(parsedUrls.length))}
            </span>
            <div className="flex items-center gap-2">
              {fastest ? (
                <Button type="button" variant="outline" size="sm" onClick={() => apply(fastest.url)}>
                  <Zap className="size-3.5" />
                  {i18next.t("provider:Use fastest")}
                </Button>
              ) : null}
              <Button type="button" size="sm" onClick={() => void runTest()} loading={testing} disabled={parsedUrls.length === 0}>
                <Gauge className="size-3.5" />
                {i18next.t("provider:Test speed")}
              </Button>
            </div>
          </div>

          {sortedResults.length > 0 ? (
            <div className="max-h-64 divide-y overflow-y-auto rounded-lg border">
              {sortedResults.map(item => {
                const isCurrent = item.url === currentUrl.trim();
                return (
                  <div key={item.url} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-mono" title={item.url}>{item.url}</span>
                        {isCurrent ? <Badge variant="muted">{i18next.t("provider:Current")}</Badge> : null}
                      </div>
                      {!item.reachable && item.message ? (
                        <p className="text-destructive truncate" title={item.message}>{item.message}</p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge variant={latencyVariant(item)}>
                        {item.reachable ? `${item.latencyMs} ms` : i18next.t("provider:Unreachable")}
                      </Badge>
                      {item.reachable ? (
                        <Button type="button" variant="outline" size="xs" onClick={() => apply(item.url)} disabled={isCurrent}>
                          {isCurrent ? <Check className="size-3" /> : i18next.t("provider:Use")}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>
            {i18next.t("general:Close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
