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

package object

import (
	"context"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/apache/casbin-gateway/proxy"
)

type ProviderConnectivity struct {
	Reachable  bool   `json:"reachable"`
	StatusCode int    `json:"statusCode,omitempty"`
	LatencyMs  int64  `json:"latencyMs"`
	Message    string `json:"message,omitempty"`
}

type EndpointSpeedResult struct {
	Url string `json:"url"`
	ProviderConnectivity
}

const maxSpeedtestEndpoints = 20

// CheckProviderConnectivity checks only the configured address, without provider credentials.
func CheckProviderConnectivity(ctx context.Context, provider *Provider) ProviderConnectivity {
	return CheckAddressConnectivity(ctx, provider.BaseUrl)
}

// CheckAddressConnectivity probes one endpoint URL with HEAD without credentials.
func CheckAddressConnectivity(ctx context.Context, rawUrl string) ProviderConnectivity {
	result := ProviderConnectivity{}
	if err := validateBaseUrl(rawUrl); err != nil {
		result.Message = "invalid provider address"
		return result
	}
	target, _ := url.Parse(rawUrl)
	target.User = nil
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, http.MethodHead, target.String(), nil)
	if err != nil {
		result.Message = "invalid provider address"
		return result
	}
	client := &http.Client{Transport: proxy.Transport(), CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	start := time.Now()
	response, err := client.Do(request)
	result.LatencyMs = time.Since(start).Milliseconds()
	if err != nil {
		if failure, ok := err.(*url.Error); ok {
			err = failure.Err
		}
		result.Message = err.Error()
		return result
	}
	response.Body.Close()
	result.Reachable = true
	result.StatusCode = response.StatusCode
	return result
}

// SpeedtestEndpoints probes up to maxSpeedtestEndpoints unique URLs concurrently.
func SpeedtestEndpoints(ctx context.Context, urls []string) []EndpointSpeedResult {
	unique := make([]string, 0, len(urls))
	seen := make(map[string]bool, len(urls))
	for _, raw := range urls {
		trimmed := strings.TrimSpace(raw)
		if trimmed == "" || seen[trimmed] {
			continue
		}
		seen[trimmed] = true
		unique = append(unique, trimmed)
		if len(unique) >= maxSpeedtestEndpoints {
			break
		}
	}

	results := make([]EndpointSpeedResult, len(unique))
	var wg sync.WaitGroup
	for index, endpoint := range unique {
		wg.Add(1)
		go func(i int, targetUrl string) {
			defer wg.Done()
			results[i] = EndpointSpeedResult{
				Url:                  targetUrl,
				ProviderConnectivity: CheckAddressConnectivity(ctx, targetUrl),
			}
		}(index, endpoint)
	}
	wg.Wait()
	return results
}
