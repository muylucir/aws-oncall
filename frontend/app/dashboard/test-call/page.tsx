"use client";

import { useState, useCallback } from "react";

import Alert from "@cloudscape-design/components/alert";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Textarea from "@cloudscape-design/components/textarea";
import type { SelectProps } from "@cloudscape-design/components/select";

import { useTeams } from "@/hooks/use-teams";
import { useFlash } from "@/components/cloudscape/flash-context";

const SOURCE_OPTIONS: SelectProps.Options = [
  { value: "datadog", label: "Datadog" },
  { value: "cloudwatch", label: "CloudWatch" },
  { value: "grafana", label: "Grafana" },
  { value: "custom", label: "Custom Webhook" },
];

function buildDefaultPayload(source: string, teamName: string): string {
  const payloads: Record<string, unknown> = {
    datadog: {
      alert_type: "error",
      meta: {
        monitor: {
          id: 999999,
          name: "[TEST] High CPU on prod-server-01",
        },
        transition: {
          trans_name: "Triggered",
          trans_type: "alert",
        },
        states: {
          source_state: "OK",
          dest_state: "Alert",
        },
      },
      tags: [`team:${teamName}`, "env:production"],
    },
    cloudwatch: {
      alarmName: `[${teamName}] High CPU Utilization`,
      state: { value: "ALARM", reason: "Threshold exceeded" },
      previousState: { value: "OK" },
    },
    grafana: {
      title: "[TEST] High CPU on prod-server-01",
      ruleUid: "test-rule-001",
      state: "alerting",
      tags: { team: teamName, env: "production" },
    },
    custom: {
      alertId: "custom-001",
      alertName: "[TEST] Custom Alert",
      status: "critical",
      team: teamName,
      tags: { env: "production" },
    },
  };
  return JSON.stringify(payloads[source] ?? payloads["datadog"], null, 2);
}

export default function TestCallPage() {
  const { teams } = useTeams();
  const flash = useFlash();

  const [selectedTeam, setSelectedTeam] = useState<SelectProps.Option | null>(null);
  const [selectedSource, setSelectedSource] = useState<SelectProps.Option>(SOURCE_OPTIONS[0]);
  const [payload, setPayload] = useState(() => buildDefaultPayload("datadog", "platform"));
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    success: boolean;
    message: string;
  } | null>(null);

  const teamOptions: SelectProps.Options = teams.map((t) => ({
    value: t.name,
    label: t.name,
  }));

  const handleTeamChange = useCallback((option: SelectProps.Option) => {
    setSelectedTeam(option);
    const teamName = option.value ?? "platform";
    const sourceKey = selectedSource.value ?? "datadog";
    setPayload(buildDefaultPayload(sourceKey, teamName));
  }, [selectedSource]);

  const handleSourceChange = useCallback((option: SelectProps.Option) => {
    setSelectedSource(option);
    const sourceKey = option.value ?? "datadog";
    const teamName = selectedTeam?.value ?? "platform";
    setPayload(buildDefaultPayload(sourceKey, teamName));
  }, [selectedTeam]);

  const handleSubmit = async () => {
    if (!selectedTeam) {
      flash.error("팀을 선택해주세요");
      return;
    }

    try {
      JSON.parse(payload);
    } catch {
      flash.error("올바른 JSON 형식이 아닙니다");
      return;
    }

    setLoading(true);
    setResult(null);

    try {
      const res = await fetch("/api/test-call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teamName: selectedTeam.value, alertSource: selectedSource.value, mockPayload: payload }),
      });
      const data = await res.json();

      if (res.ok) {
        setResult({ success: true, message: data.message });
        flash.success(data.message);
      } else {
        setResult({ success: false, message: data.error });
        flash.error(data.error);
      }
    } catch {
      setResult({ success: false, message: "테스트 콜 발신에 실패했습니다" });
      flash.error("테스트 콜 발신에 실패했습니다");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: 800 }}>
      <Container
        header={
          <Header
            variant="h2"
            description="선택한 팀에 테스트 알람을 발신합니다. 실제 온콜 담당자에게 전화가 발신되니 주의해주세요."
          >
            테스트 콜 발신
          </Header>
        }
      >
        <SpaceBetween size="l">
          <FormField label="팀 선택">
            <Select
              selectedOption={selectedTeam}
              onChange={({ detail }) => handleTeamChange(detail.selectedOption)}
              options={teamOptions}
              placeholder="팀을 선택하세요"
            />
          </FormField>

          <FormField label="알림 소스">
            <Select
              selectedOption={selectedSource}
              onChange={({ detail }) => handleSourceChange(detail.selectedOption)}
              options={SOURCE_OPTIONS}
            />
          </FormField>

          <FormField label="Mock JSON 페이로드">
            <Textarea
              value={payload}
              onChange={({ detail }) => setPayload(detail.value)}
              rows={14}
            />
          </FormField>

          <Button
            variant="primary"
            onClick={handleSubmit}
            loading={loading}
            disabled={!selectedTeam}
            fullWidth
          >
            테스트 콜 발신
          </Button>

          {result && (
            <Alert type={result.success ? "success" : "error"}>
              {result.message}
            </Alert>
          )}
        </SpaceBetween>
      </Container>
    </div>
  );
}
