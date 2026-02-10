"use client";

import { useState } from "react";
import { Phone, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useTeams } from "@/hooks/use-teams";

const DEFAULT_PAYLOAD = JSON.stringify(
  {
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
    tags: ["team:platform", "env:production", "test:true"],
  },
  null,
  2
);

export default function TestCallPage() {
  const { teams } = useTeams();
  const [teamName, setTeamName] = useState("");
  const [payload, setPayload] = useState(DEFAULT_PAYLOAD);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    success: boolean;
    message: string;
  } | null>(null);

  const handleSubmit = async () => {
    if (!teamName) {
      toast.error("팀을 선택해주세요");
      return;
    }

    try {
      JSON.parse(payload);
    } catch {
      toast.error("올바른 JSON 형식이 아닙니다");
      return;
    }

    setLoading(true);
    setResult(null);

    try {
      const res = await fetch("/api/test-call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teamName, mockPayload: payload }),
      });
      const data = await res.json();

      if (res.ok) {
        setResult({ success: true, message: data.message });
        toast.success(data.message);
      } else {
        setResult({ success: false, message: data.error });
        toast.error(data.error);
      }
    } catch {
      setResult({ success: false, message: "테스트 콜 발신에 실패했습니다" });
      toast.error("테스트 콜 발신에 실패했습니다");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto">
      <Card>
        <CardHeader>
          <CardTitle>테스트 콜 발신</CardTitle>
          <CardDescription>
            선택한 팀에 테스트 알람을 발신합니다. 실제 온콜 담당자에게 전화가
            발신되니 주의해주세요.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>팀 선택</Label>
            <Select value={teamName} onValueChange={setTeamName}>
              <SelectTrigger>
                <SelectValue placeholder="팀을 선택하세요" />
              </SelectTrigger>
              <SelectContent>
                {teams.map((t) => (
                  <SelectItem key={t.id} value={t.name}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Mock JSON 페이로드</Label>
            <Textarea
              className="font-mono text-sm min-h-[280px]"
              value={payload}
              onChange={(e) => setPayload(e.target.value)}
            />
          </div>

          <Button
            className="w-full"
            onClick={handleSubmit}
            disabled={loading || !teamName}
          >
            {loading ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Phone className="mr-2 h-4 w-4" />
            )}
            테스트 콜 발신
          </Button>

          {result && (
            <div
              className={`rounded-md p-4 text-sm ${
                result.success
                  ? "bg-green-50 text-green-800 border border-green-200"
                  : "bg-red-50 text-red-800 border border-red-200"
              }`}
            >
              {result.message}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
